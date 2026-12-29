const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {parseCode,parseSchema}=require('./source-parser.cjs');
const {Store}=require('./store.cjs');
const {runAgent,parseOutput}=require('./agents.cjs');
const {localSnapshot,remoteSnapshot,safePath}=require('./snapshots.cjs');
const {proposal,applyMigration}=require('./migrations.cjs');
const {planMigration}=require('./planning.cjs');
const {document}=require('./reports.cjs');
const {analyze}=require('./analyzer.cjs');
const {redact}=require('./redact.cjs');
const codec={encode:s=>Buffer.from(s),decode:b=>b.toString()};

test('AST parser ignores comments and strings while retaining members, interfaces, routes and client calls',()=>{
 const r=parseCode('feature.tsx',`// class Ghost {}\nconst sample="router.get('/fake', handler)";\ninterface Order { id: string; save(): void; }\nclass Service extends Base { run(){} }\nrouter.get('/orders', handler);\nfunction Orders(){fetch('/orders');return <div/>}`);
 assert.deepEqual(r.classes.map(c=>c.name),['Order','Service']);assert.ok(r.classes[0].members.includes('save()'));assert.equal(r.routes.length,1);assert.equal(r.apiCalls[0].owner,'Orders');assert.ok(r.screens.some(s=>s.name==='Orders'));
});
test('SQL and Prisma ignore commented schema declarations',()=>{
 assert.equal(parseSchema('schema.sql','-- CREATE TABLE ghost (id INT);\nCREATE TABLE real (id INT);').entities[0].name,'real');
 const r=parseSchema('schema.prisma','// model Ghost { id String }\nmodel Customer {\n id String @id\n}\nmodel Order {\n customer Customer\n}');assert.equal(r.entities.length,2);assert.deepEqual(r.entities[1].refs,['Customer']);
});
test('persistent store recovers interrupted jobs, preserves batch history and redacts action secrets',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-store-'));try{let s=new Store(root,codec);s.batch('repo',[{id:'f',state:'Running'}],'first');s.batch('repo',[{id:'g',state:'Completed'}],'second');s.event('test','repo',{authorization:'password=secret',key:'sk-'+'a'.repeat(30)});s=new Store(root,codec);assert.equal(s.state.batches.length,2);assert.equal(s.state.batches[0].jobs[0].state,'Interrupted');assert.ok(!JSON.stringify(s.state.events).includes('sk-'+'a'.repeat(30)));assert.ok(!JSON.stringify(s.state.events).includes('password=secret'));}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('snapshots are stable after original source changes and omit sensitive files',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-snapshot-'));try{const source=path.join(root,'source'),dest=path.join(root,'snapshots');await fs.mkdir(source);await fs.writeFile(path.join(source,'app.ts'),'class First {}');await fs.writeFile(path.join(source,'.env'),'password=private');const snapshot=await localSnapshot(source,dest);await fs.writeFile(path.join(source,'app.ts'),'class Second {}');assert.equal(await fs.readFile(path.join(snapshot.root,'app.ts'),'utf8'),'class First {}');await assert.rejects(fs.stat(path.join(snapshot.root,'.env')));assert.match(snapshot.commit,/^snapshot:/);assert.throws(()=>safePath('../outside'));}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('GitHub connector pins commit before fetching blobs and does not follow repository symlinks',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-remote-'));const calls=[];try{const mock=async(url,options)=>{calls.push({url,authorization:options.headers.Authorization});if(url.includes('/commits/'))return Response.json({sha:'abc123'});if(url.includes('/git/trees/'))return Response.json({tree:[{type:'blob',mode:'100644',path:'app.ts',sha:'blob'},{type:'blob',mode:'120000',path:'escape',sha:'symlink'}]});return Response.json({content:Buffer.from('class Remote {}').toString('base64')});};const result=await remoteSnapshot({provider:'github',owner:'team',repository:'repo',ref:'main'},root,'test-token',mock);assert.equal(result.commit,'abc123');assert.ok(calls[1].url.includes('/git/trees/abc123'));assert.ok(calls.every(c=>c.authorization==='Bearer test-token'));assert.equal(await fs.readFile(path.join(result.root,'app.ts'),'utf8'),'class Remote {}');await assert.rejects(fs.stat(path.join(result.root,'escape')));}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('Azure connector resolves the exact branch and pins item requests to its commit',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-azure-'));const urls=[];try{const mock=async(url)=>{urls.push(url);if(url.includes('/refs?'))return Response.json({value:[{name:'refs/heads/main',objectId:'a'.repeat(40)}]});if(url.includes('/items?'))return Response.json({value:[{gitObjectType:'blob',path:'/src/app.ts',objectId:'blob1'}]});return new Response('export const azure=true;');};const result=await remoteSnapshot({provider:'azure',organization:'org',project:'project',repository:'repo',ref:'main'},root,'token',mock);assert.equal(result.commit,'a'.repeat(40));assert.ok(urls[1].includes('versionDescriptor.versionType=commit'));assert.equal(await fs.readFile(path.join(result.root,'src/app.ts'),'utf8'),'export const azure=true;');}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('rapid encrypted-state replacement retains every action on Windows',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-write-'));try{const s=new Store(root,codec);for(let i=0;i<30;i++)s.event('event','s',{i});const restored=new Store(root,codec);assert.equal(restored.state.events.length,30);}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('agent rejects ungrounded claims, unapproved file edits and unapproved sharing',async()=>{
 const output={summary:'test',claims:[{text:'fact',confidence:'confirmed-declaration',evidenceIds:['not-real']}],risks:[],changes:[]};assert.throws(()=>parseOutput(JSON.stringify(output),[],[]));
 output.claims=[];output.changes=[{file:'outside.ts',content:'x',reason:'x'}];assert.throws(()=>parseOutput(JSON.stringify(output),[],[]));
 await assert.rejects(runAgent({task:'test',policy:{},repo:{},results:[]},()=>{}),/sharing|sharing|Allow/);
 const result=await runAgent({task:'test',policy:{allowMetadata:true},repo:{name:'r',commit:'c',dependencies:[]},results:[]},async()=>({text:JSON.stringify({summary:'ok',claims:[],risks:[],changes:[]}),usage:{input_tokens:3}}));assert.equal(result.result.summary,'ok');assert.equal(result.usage.input_tokens,3);
});
test('version-specific plans detect peer conflicts and bind estimates to repository identity',()=>{
 const repo={id:'a',commit:'a-commit',dependencies:[{name:'react',version:'^18.2.0',resolvedVersion:'18.2.0'}],resolvedDependencies:[{name:'consumer',peerDependencies:{react:'^18'}}]};const p=planMigration(repo,{package:'react',version:'19.2.0',minDays:2,maxDays:4,engineers:2,ratePerDay:100});assert.equal(p.peerConflicts.length,1);assert.equal(p.repoId,'a');assert.deepEqual(p.effort.costRange,[400,800]);
});
test('report documents have distinct structures rather than changing the heading',()=>{
 const repo={name:'r',commit:'c',files:1,dependencies:[],findings:[],gaps:[]};const feature={id:'f',name:'orders',routes:[{method:'GET',path:'/orders',file:'a.ts',line:1}],classes:[],entities:[],screens:[],imports:[],evidence:[{file:'a.ts'}],gaps:[]};assert.match(document(repo,[feature],'Business requirements draft'),/Business rules|business rules/);assert.match(document(repo,[feature],'Use case review checklist'),/Preconditions:/);assert.match(document(repo,[feature],'Traceability matrix'),/Baseline \| Target/);
});
test('reviewed patches apply to an isolated Git branch, leave source unchanged and reject stale bases',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-patch-'));try{const source=path.join(root,'snapshot');await fs.mkdir(source);await fs.writeFile(path.join(source,'package.json'),'{"dependencies":{"react":"18.2.0"}}');const repo={id:'r',commit:'snapshot-1',dependencies:[{name:'react',file:'package.json'}]};const p=await proposal(source,repo,{package:'react',version:'19.2.0'});await assert.rejects(applyMigration(p,source,path.join(root,'patches'),{}));const applied=await applyMigration(p,source,path.join(root,'patches'),{reviewer:'Owner',commit:repo.commit,confirm:true});assert.equal(JSON.parse(await fs.readFile(path.join(applied.worktree,'package.json'),'utf8')).dependencies.react,'19.2.0');assert.equal(JSON.parse(await fs.readFile(path.join(source,'package.json'),'utf8')).dependencies.react,'18.2.0');await fs.writeFile(path.join(source,'package.json'),'{}');await assert.rejects(applyMigration(p,source,path.join(root,'patches2'),{reviewer:'Owner',commit:repo.commit,confirm:true}),/changed/);}finally{await fs.rm(root,{recursive:true,force:true});}
});
test('inventory retains all candidate features and resolves npm lockfile versions',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-coverage-'));try{for(let i=0;i<42;i++){await fs.mkdir(path.join(root,'src','features','f'+i),{recursive:true});await fs.writeFile(path.join(root,'src','features','f'+i,'index.ts'),'export const value=1;');}await fs.writeFile(path.join(root,'package.json'),'{"dependencies":{"react":"^19"}}');await fs.writeFile(path.join(root,'package-lock.json'),'{"packages":{"node_modules/react":{"version":"19.2.0"}}}');const repo=await analyze(root);assert.equal(repo.features.length,42);assert.equal(repo.dependencies[0].resolvedVersion,'19.2.0');}finally{await fs.rm(root,{recursive:true,force:true});}
});
