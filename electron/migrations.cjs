const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const exec=promisify(execFile);
const {safePath,sensitive}=require('./snapshots.cjs');
const {redact}=require('./redact.cjs');
const standards=require('./standards.cjs');
async function digest(file){return createHash('sha256').update(await fs.readFile(file)).digest('hex');}
async function proposal(root,repo,request){
 const changes=[];
 if(request.package&&request.version){if(!/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(request.version))throw Error('Choose an exact semantic target version');for(const dep of repo.dependencies.filter(d=>d.name===request.package)){const file=safePath(dep.file),text=await fs.readFile(path.join(root,file),'utf8'),json=JSON.parse(text);for(const section of ['dependencies','devDependencies','peerDependencies','optionalDependencies'])if(json[section]?.[request.package])json[section][request.package]=request.version;changes.push({file,before:text,content:JSON.stringify(json,null,2)+'\n',reason:`Set ${request.package} to exact target ${request.version}; lockfile regeneration and compatibility verification required`});}}
 if(request.changes)for(const edit of request.changes){safePath(edit.file);if(sensitive(edit.file))throw Error('Sensitive files cannot be patched');const current=await fs.readFile(path.join(root,edit.file),'utf8');if(redact(current)!==current||edit.content.includes('[REDACTED'))throw Error('Secret-bearing or redacted source cannot be patched automatically');changes.push({...edit,before:current});}
 if(!changes.length||changes.length>8)throw Error('Proposal must contain 1–8 reviewed file changes');
 const baseline=await standards.scanRepository(root);
 const formatted=await standards.formatEdits(changes,baseline.policy);
 const unique=new Map();for(const change of formatted){if(change.content.length>100000)throw Error('Patch content exceeds limit');unique.set(change.file,{...change,baseDigest:await digest(path.join(root,change.file))});}
 const edits=[...unique.values()],overrides=Object.fromEntries(edits.map(c=>[c.file,c.content]));
 const target=await standards.scanRepository(root,{policy:baseline.policy,overrides});
 const comparison=standards.compareScans(baseline,target,edits.map(c=>c.file));
 const protectedFiles=new Set([...baseline.policy.sources.map(s=>s.file.split('#')[0]),...baseline.externalChecks.filter(c=>c.type==='typecheck').flatMap(()=>baseline.findings.filter(f=>f.file.includes('tsconfig')).map(f=>f.file))]);
 const changedPolicy=edits.filter(c=>c.before!==c.content&&((protectedFiles.has(c.file)&&c.file!=='package.json')||/(?:^|\/)tsconfig(?:\.[\w-]+)?\.json$/.test(c.file)));
 for(const change of edits.filter(c=>/(?:^|\/)package\.json$/.test(c.file))){const before=JSON.parse(change.before),after=JSON.parse(change.content);if(JSON.stringify(before.eslintConfig)!==JSON.stringify(after.eslintConfig)||JSON.stringify(before.prettier)!==JSON.stringify(after.prettier)||['lint','format:check','typecheck','lint:sql','test:sql','test:architecture'].some(key=>before.scripts?.[key]!==after.scripts?.[key]))changedPolicy.push(change);}
 if(changedPolicy.length){comparison.allowed=false;comparison.status='Blocked';comparison.reasons.push('Standards/configuration changes require a separately reviewed baseline; migration policy cannot be weakened by a patch.');}
 return {id:randomUUID(),repoId:repo.id,commit:repo.commit,time:new Date().toISOString(),state:'Proposed',changes:edits,approval:null,validation:[],exceptions:[],rollback:null,standards:{baseline,target,comparison}};
}
async function applyMigration(item,root,storage,approval){
 if(item.state!=='Proposed'||!approval?.reviewer||approval.commit!==item.commit||approval.confirm!==true)throw Error('Explicit review for this exact snapshot is required');
 for(const change of item.changes){safePath(change.file);if(await digest(path.join(root,change.file))!==change.baseDigest)throw Error('Snapshot changed since proposal; generate and review again');}
 const baseline=await standards.scanRepository(root);
 if(item.standards&&JSON.stringify(baseline.policy)!==JSON.stringify(item.standards.baseline.policy))throw Error('Standards baseline changed; generate and review a new proposal');
 if(item.standards&&baseline.fingerprint!==item.standards.baseline.fingerprint)throw Error('Snapshot source/configuration changed since standards review; generate a new proposal');
 const target=await standards.scanRepository(root,{policy:baseline.policy,overrides:Object.fromEntries(item.changes.map(c=>[c.file,c.content]))});
 const comparison=standards.compareScans(baseline,target,item.changes.map(c=>c.file));
 if(!comparison.allowed||item.standards?.comparison.allowed===false)throw Error('Coding standards gate blocked migration: '+[...comparison.reasons,...(item.standards?.comparison.reasons||[])].join(' '));
 const worktree=path.join(storage,item.id);await fs.cp(root,worktree,{recursive:true,dereference:false});
 const emptyConfig=path.join(storage,'empty-git-config'),templates=path.join(storage,'empty-git-templates');await fs.writeFile(emptyConfig,'');await fs.mkdir(templates,{recursive:true});
 const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,GIT_CONFIG_GLOBAL:emptyConfig,GIT_CONFIG_NOSYSTEM:'1',GIT_TEMPLATE_DIR:templates};
 try{await exec('git',['-C',worktree,'init'],{timeout:10000,env});await exec('git',['-C',worktree,'add','--all'],{timeout:10000,env});await exec('git',['-C',worktree,'-c','user.name=Traverse','-c','user.email=traverse@localhost','commit','--allow-empty','-m','Snapshot baseline'],{timeout:10000,env});await exec('git',['-C',worktree,'checkout','-b','traverse/'+item.id],{timeout:10000,env});for(const change of item.changes)await fs.writeFile(path.join(worktree,change.file),change.content,'utf8');}catch(error){throw Error('Isolated migration workspace failed: '+error.message);}
 const actual=await standards.scanRepository(worktree,{policy:baseline.policy});
 const actualComparison=standards.compareScans(baseline,actual,item.changes.map(c=>c.file));
 if(!actualComparison.allowed)throw Error('Written migration workspace failed the standards gate; original source remains unchanged.');
 return {...item,state:'Applied to isolated branch',worktree,standards:{baseline,target:actual,comparison:actualComparison},approval:{reviewer:approval.reviewer,time:new Date().toISOString(),commit:item.commit},rollback:{sourceSnapshot:root,procedure:'Original snapshot and source are unchanged. Discard this isolated branch to roll back.',rehearsed:false}};
}
async function validateMigration(item,command,image='node:22-alpine'){
 if(!item.worktree)throw Error('Apply to an isolated branch first');
 const commands={unit:['node','--test'],build:['npm','run','build'],lint:['npm','run','lint'],format:['npm','run','format:check'],typecheck:['npm','run','typecheck'],'sql-lint':['npm','run','lint:sql'],'sql-test':['npm','run','test:sql'],architecture:['npm','run','test:architecture'],contract:['npm','run','test:contract'],e2e:['npm','run','test:e2e'],visual:['npm','run','test:visual'],accessibility:['npm','run','test:a11y'],security:['npm','run','test:security'],performance:['npm','run','test:performance'],data:['npm','run','test:data']};
 if(!commands[command]||!/^node:\d+(?:\.\d+)?(?:-alpine)?$/.test(image))throw Error('Use an approved verification command and Node image');
 const started=Date.now(),name='traverse-'+randomUUID();let output,status;
 const script='mkdir -p /tmp/work && cp -R /workspace/. /tmp/work/ && cd /tmp/work && '+commands[command].join(' ');
 try{const result=await exec('docker',['run','--rm','--name',name,'--pull=never','--network=none','--memory=512m','--cpus=1','--pids-limit=128','--cap-drop=ALL','--security-opt=no-new-privileges','--read-only','--tmpfs','/tmp:rw,nosuid,size=256m','--mount',`type=bind,source=${item.worktree},target=/workspace,readonly`,'--workdir','/workspace',image,'sh','-c',script],{timeout:120000,maxBuffer:1000000,windowsHide:true,env:{PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,HOME:process.env.HOME}});output=redact(result.stdout+'\n'+result.stderr);status='Pass';}catch(error){output=redact((error.stdout||'')+'\n'+(error.stderr||error.message));status=error.code==='ENOENT'||/Cannot connect|not found|No such image|missing script/i.test(output)?'Untested':'Fail';try{await exec('docker',['rm','-f',name],{timeout:5000,windowsHide:true});}catch{}}
 return {type:command,status,output,elapsedMs:Date.now()-started,time:new Date().toISOString(),network:'none',memory:'512m',baseline:'Not run — target-only result does not prove parity'};
}
module.exports={proposal,applyMigration,validateMigration};
