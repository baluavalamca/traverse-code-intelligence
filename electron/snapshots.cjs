const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const git=promisify(execFile);
const ignore=new Set(['node_modules','.git','dist','build','vendor','.next','coverage','release','.venv']);
function safePath(value){const file=value.replaceAll('\\','/');if(!file||file.startsWith('/')||file.split('/').some(p=>['..','.git'].includes(p))||/[:\0]/.test(file))throw Error('Unsafe repository path');return file;}
function sensitive(file){return /(?:^|\/)(?:\.env(?:\..*)?|id_rsa|id_ed25519|credentials(?:\.json)?|\.npmrc)$/i.test(file)||/\.(?:pem|key|pfx|p12)$/i.test(file);}
async function localSnapshot(root,storage,ref='HEAD',signal){
 if(typeof ref!=='string'||ref.startsWith('-')||!/^[\w./-]{1,200}$/.test(ref))throw Error('Invalid Git ref');
 const destination=path.join(storage,randomUUID()),gaps=[];await fs.mkdir(destination,{recursive:true,mode:0o700});let commit=null,branch='Local files',bytes=0,count=0;
 try{
  commit=(await git('git',['-C',root,'rev-parse','--verify',`${ref}^{commit}`],{timeout:10000,signal})).stdout.trim();
 }catch{gaps.push('No Git commit selected: immutable copy of local files; no claim of commit equivalence.');}
 const digest=createHash('sha256');
 async function write(file,buffer){signal?.throwIfAborted();safePath(file);if(sensitive(file)){gaps.push(`Sensitive configuration excluded: ${file}`);return;}if(count>=12000||bytes+buffer.length>40000000){gaps.push('Snapshot file/40 MB budget reached; content omitted');return;}if(buffer.length>1000000){gaps.push(`File exceeds 1 MB snapshot limit: ${file}`);return;}const full=path.join(destination,file);await fs.mkdir(path.dirname(full),{recursive:true});await fs.writeFile(full,buffer,{mode:0o600});digest.update(file);digest.update(buffer);bytes+=buffer.length;count++;}
 if(commit){
  branch=ref;const tar=require('tar');const archive=path.join(destination,'.snapshot.tar');
  const data=await git('git',['-C',root,'archive','--format=tar',commit],{encoding:'buffer',timeout:30000,maxBuffer:60000000,signal});await fs.writeFile(archive,data.stdout);
  const entries=[];await tar.t({file:archive,onReadEntry:entry=>{const file=safePath(entry.path);if(sensitive(file)){gaps.push('Sensitive configuration excluded from Git snapshot');return;}if(entry.type==='File'&&!file.split('/').some(p=>ignore.has(p))){if(entries.length<12000)entries.push(file);else gaps.push('12,000 file Git snapshot limit reached');}}});
  await tar.x({file:archive,cwd:destination,strict:true,filter:(file,entry)=>entry.type==='Directory'||(entry.type==='File'&&entries.includes(file)&&entry.size<=1000000)});await fs.unlink(archive);
  let total=0;for(const file of entries.sort()){try{const buffer=await fs.readFile(path.join(destination,file));total+=buffer.length;if(total>40000000)throw Error('Git snapshot exceeds 40 MB; choose a smaller repository');digest.update(file);digest.update(buffer);count++;bytes+=buffer.length;}catch(error){if(error.code==='ENOENT')gaps.push(`Oversized Git file omitted: ${file}`);else throw error;}}
 }else{
  async function walk(dir,depth=0){if(depth>16){gaps.push('Snapshot depth limit reached');return;}for(const entry of await fs.readdir(dir,{withFileTypes:true})){if(entry.isSymbolicLink()){gaps.push('Symbolic link skipped');continue;}const relative=path.relative(root,path.join(dir,entry.name)).replaceAll('\\','/');if(entry.isDirectory()){if(!ignore.has(entry.name))await walk(path.join(dir,entry.name),depth+1);}else if(entry.isFile()){const stat=await fs.stat(path.join(dir,entry.name));if(stat.size<=1000000)await write(relative,await fs.readFile(path.join(dir,entry.name)));else gaps.push(`Oversized file omitted: ${relative}`);}}}await walk(root);
 }
 return {root:destination,commit:commit||'snapshot:'+digest.digest('hex'),branch,sourceRoot:root,snapshotId:path.basename(destination),gaps:[...new Set(gaps)],files:count,bytes};
}
async function remoteSnapshot(config,storage,token,fetcher=fetch,signal){
 const provider=config.provider;if(!['github','azure'].includes(provider))throw Error('Unsupported connector');
 const destination=path.join(storage,randomUUID());await fs.mkdir(destination,{recursive:true,mode:0o700});let total=0;
 const gaps=[],maxFiles=500,headers=provider==='github'?{Accept:'application/vnd.github+json',...(token?{Authorization:'Bearer '+token}:{})}:{Accept:'application/json',...(token?{Authorization:'Basic '+Buffer.from(':'+token).toString('base64')}:{})};
 async function request(url,raw=false){const host=new URL(url).hostname;if(!['api.github.com','dev.azure.com'].includes(host))throw Error('Unapproved connector host');const response=await fetcher(url,{headers,redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)});if(!response.ok)throw Error(`Connector HTTP ${response.status}`);const chunks=[];let bytes=0;const reader=response.body.getReader();while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>20000000){await reader.cancel();throw Error('Connector response too large');}chunks.push(value);}const text=Buffer.concat(chunks);return raw?text:JSON.parse(text.toString('utf8'));}
 const segment=value=>{if(typeof value!=='string'||!value||value.length>200||/[\r\n]/.test(value))throw Error('Missing connector field');return encodeURIComponent(value);};let commit,entries,blob;
 if(provider==='github'){
  const base=`https://api.github.com/repos/${segment(config.owner)}/${segment(config.repository)}`;const info=await request(`${base}/commits/${segment(config.ref||'main')}`);commit=info.sha;
  const tree=await request(`${base}/git/trees/${commit}?recursive=1`);if(tree.truncated)gaps.push('GitHub tree truncated by provider');entries=tree.tree.filter(e=>e.type==='blob'&&e.mode!=='120000');blob=async e=>Buffer.from((await request(`${base}/git/blobs/${e.sha}`)).content.replace(/\s/g,''),'base64');
 }else{
  const base=`https://dev.azure.com/${segment(config.organization)}/${segment(config.project)}/_apis/git/repositories/${segment(config.repository)}`;const ref=config.ref||'main';
  if(/^[a-f\d]{40}$/i.test(ref))commit=ref;else{const refs=await request(`${base}/refs?filter=${encodeURIComponent('heads/'+ref)}&api-version=7.1`);commit=refs.value?.find(r=>r.name==='refs/heads/'+ref)?.objectId;if(!commit)throw Error('Azure branch not found');}
  const items=await request(`${base}/items?recursionLevel=Full&versionDescriptor.versionType=commit&versionDescriptor.version=${commit}&api-version=7.1`);entries=items.value.filter(e=>e.gitObjectType==='blob').map(e=>({path:e.path.replace(/^\//,''),sha:e.objectId}));blob=e=>request(`${base}/blobs/${e.sha}?api-version=7.1`,true);
 }
 const candidates=entries.filter(e=>!sensitive(e.path)&&!e.path.split('/').some(p=>ignore.has(p)));if(candidates.length>maxFiles)gaps.push(`${candidates.length-maxFiles} remote files omitted by ${maxFiles} file limit`);
 let next=0;await Promise.all(Array.from({length:3},async()=>{while(next<Math.min(candidates.length,maxFiles)){const entry=candidates[next++];safePath(entry.path);if(entry.size>1000000){gaps.push(`Oversized remote file omitted: ${entry.path}`);continue;}const buffer=await blob(entry);total+=buffer.length;if(total>40000000)throw Error('Remote snapshot exceeds 40 MB');if(buffer.length>1000000){gaps.push(`Oversized remote file omitted: ${entry.path}`);continue;}const target=path.join(destination,entry.path);await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,buffer,{mode:0o600});}}));
 return {root:destination,commit,branch:config.ref||'main',sourceRoot:null,snapshotId:path.basename(destination),gaps,provider,bytes:total};
}
module.exports={localSnapshot,remoteSnapshot,safePath,sensitive};
