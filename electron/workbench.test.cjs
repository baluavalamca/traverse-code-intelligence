const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {inspectFeature}=require('./feature-worker.cjs');
const {FeatureQueue}=require('./feature-queue.cjs');
const {checkSource,checkSources,sourceCatalog}=require('./sources.cjs');

test('static feature analysis extracts classes, imports, routes and schema evidence without executing source',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-feature-'));
 try{
  await fs.writeFile(path.join(root,'route.ts'),"import {Base} from './base';\nclass Orders extends Base {}\nrouter.post('/orders', handler);\nthrow new Error('MUST NOT EXECUTE');");
  await fs.writeFile(path.join(root,'schema.sql'),'CREATE TABLE customers (id UUID PRIMARY KEY);\nCREATE TABLE orders (id UUID PRIMARY KEY, customer_id UUID REFERENCES customers(id), total DECIMAL(10,2));');
  const r=await inspectFeature(root,{id:'one',name:'orders',paths:['route.ts','schema.sql','../outside.ts']});
  assert.equal(r.classes[0].name,'Orders');assert.equal(r.classes[0].parent,'Base');assert.equal(r.classes[0].line,2);
  assert.equal(r.routes[0].path,'/orders');assert.equal(r.imports[0].target,'./base');assert.equal(r.entities.length,2);assert.deepEqual(r.entities[1].refs,['customers']);assert.equal(r.evidence.length,2);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('queue uses independent worker threads, respects concurrency and reaches terminal states',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-queue-'));
 try{
  await fs.writeFile(path.join(root,'a.ts'),'class A {}');let maxRunning=0;
  const terminal=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Queue timeout')),10000);const q=new FeatureQueue(jobs=>{maxRunning=Math.max(maxRunning,jobs.filter(j=>j.state==='Running').length);if(jobs.length===4&&jobs.every(j=>j.state==='Completed')){clearTimeout(timer);resolve(jobs);}});q.start(root,[0,1,2,3].map(i=>({id:String(i),name:'feature '+i,paths:['a.ts']})),2);});
  assert.equal(maxRunning,2);assert.equal(terminal.length,4);assert.ok(terminal.every(j=>j.result.classes[0].name==='A'));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});

test('cancel marks queued/running workers without claiming completion',async()=>{
 const q=new FeatureQueue(()=>{});q.start(os.tmpdir(),[{id:'a',name:'a',paths:[]},{id:'b',name:'b',paths:[]}],1);q.cancel();assert.ok(q.snapshot().every(j=>j.state==='Cancelled'));
 await Promise.all([...q.workers.values()].map(w=>w.terminate()));
});

test('official checks constrain redirects and surface failures and release metadata',async()=>{
 const source=sourceCatalog(['react'])[0];
 const blocked=await checkSource(source,async()=>new Response('',{status:302,headers:{location:'http://127.0.0.1/private'}}));assert.equal(blocked.status,'Failed');assert.match(blocked.note,/approved/);
 const fail=await checkSource(source,async()=>new Response('',{status:429}));assert.equal(fail.status,'Failed');assert.match(fail.note,/429/);
 const release=await checkSource(sourceCatalog(['react'])[2],async()=>Response.json({tag_name:'vTEST',published_at:'2026-01-01T00:00:00Z'}));assert.equal(release.release.tag,'vTEST');
 let active=0,max=0;const all=await checkSources(['react','vite'],async()=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,5));active--;return new Response('<title>Official test page</title>');});assert.equal(all.length,6);assert.equal(max,3);assert.ok(all.every(r=>r.checkedAt));
});

test('editable exports preserve escaped labels, relationships, provenance and empty gaps',async()=>{
 const ts=require('typescript');const source=await fs.readFile(path.join(__dirname,'../src/diagrams.ts'),'utf8');const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const {createDiagram,toDrawio,toExcalidraw}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 const repo={name:'A <B> & "C"',commit:'abc',dependencies:[{name:'react',version:'19',file:'package.json',line:7}]};
 const d=createDiagram('Architecture',repo,[]);assert.equal(d.nodes.length,2);assert.equal(d.edges.length,1);assert.match(toDrawio(d),/&lt;B&gt; &amp; &quot;C&quot;/);assert.match(toDrawio(d),/source="n0" target="n1"/);
 const scene=JSON.parse(toExcalidraw(d));assert.equal(scene.type,'excalidraw');assert.equal(scene.version,2);assert.ok(scene.elements.some(e=>e.type==='arrow'));assert.ok(scene.elements.some(e=>e.text?.includes('package.json:7')));
 const empty=createDiagram('Database',repo,[]);assert.equal(empty.nodes.length,0);assert.ok(empty.gaps.some(g=>g.includes('No supported declarations')));
 const {XMLParser}=require('fast-xml-parser');const parsed=new XMLParser({ignoreAttributes:false,htmlEntities:true}).parse(toDrawio(d));const cells=parsed.mxfile.diagram.mxGraphModel.root.mxCell;assert.ok(cells.find(c=>c['@_id']==='n0')['@_value'].includes('\n'));
 const many=createDiagram('UML classes',repo,[{classes:Array.from({length:25},(_,i)=>({name:'Class'+i,file:'a.ts',line:i+1}))}]);assert.equal(many.nodes.length,25);
 const feature=(id,file,imports=[])=>({id,name:id,evidence:[{file,bytes:1}],imports,classes:[],entities:[],routes:[],gaps:[],finished:''});
 const linked=createDiagram('Architecture',repo,[feature('checkout','src/checkout/index.ts',[{file:'src/checkout/index.ts',target:'../shared/util',line:1},{file:'src/checkout/index.ts',target:'react',line:2}]),feature('shared','src/shared/util.ts')]);
 assert.equal(linked.edges.filter(e=>e.label==='imports (static)').length,2);
 assert.equal(linked.nodes.filter(n=>n.label==='react').length,1);
});
