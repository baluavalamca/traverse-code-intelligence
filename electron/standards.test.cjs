const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {scanRepository,compareScans,formatEdits,reportMarkdown}=require('./standards.cjs');
const {proposal,applyMigration}=require('./migrations.cjs');
const {Platform}=require('./platform.cjs');

async function fixture(files,action){const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-standards-'));try{for(const [file,text]of Object.entries(files)){await fs.mkdir(path.dirname(path.join(root,file)),{recursive:true});await fs.writeFile(path.join(root,file),text);}return await action(root);}finally{await fs.rm(root,{recursive:true,force:true});}}

test('service URLs, fixed template origins, numeric credentials and forward slash paths are checked',()=>fixture({
 'app.ts':"const connection='postgres://user:credential@db.invalid/app';\nconst api=`https://api.invalid/items/${item}`;\nconst host='192.0.2.1';\nconst folder='C:/deploy/data';\nconst tokenCount=500;\n",
 'fixtures/test.ts':'const passcode=123456;\n',
 'policy.ts':"const rules={'hardcoded-secret':'error'}; rules['hardcoded-secret']='error';\n",
},async root=>{const r=await scanRepository(root);assert.equal(r.findings.filter(f=>f.rule==='hardcoded-endpoint').length,3);assert.equal(r.findings.filter(f=>f.rule==='hardcoded-secret').length,2);assert.ok(r.findings.some(f=>f.rule==='hardcoded-path'));assert.ok(!JSON.stringify(r).includes('credential@'));}));
test('hardcoded credentials/endpoints/paths and magic numbers have evidence without exposing credential values',()=>fixture({
 'app.ts':"const apiKey = 'example-secret-8675309';\nconst url='https://api.example.invalid';\nconst folder='C:\\\\deployment\\\\data';\nsetTimeout(()=>{}, 6000);\n",
},async root=>{const r=await scanRepository(root);for(const rule of ['hardcoded-secret','hardcoded-endpoint','hardcoded-path','magic-number'])assert.ok(r.findings.some(f=>f.rule===rule),rule);assert.equal(r.findings.find(f=>f.rule==='hardcoded-secret').line,1);assert.ok(!JSON.stringify(r).includes('example-secret-8675309'));assert.ok(!reportMarkdown(r).includes('example-secret-8675309'));}));
test('AST checks ignore comments, import specifiers and environment references; named constants are allowed',()=>fixture({
 'app.ts':"// const password='fake'; debugger; eval('x');\nimport x from './module';\nconst password=process.env.PASSWORD;\nconst TIMEOUT_MS=6000;\nconst NEGATIVE_LIMIT=-3;\nsetTimeout(()=>{}, TIMEOUT_MS);\n",
},async root=>{const r=await scanRepository(root);assert.equal(r.summary.errors,0);assert.ok(!r.findings.some(f=>['hardcoded-secret','magic-number','no-debugger','no-eval'].includes(f.rule)));}));
test('ESLint JSON severities and team rule overrides are inherited, with external lint still untested',()=>fixture({
 '.eslintrc.json':'{"rules":{"no-var":"error","no-console":"off"}}',
 'app.js':'var value=1;\nconsole.log(value);\n',
},async root=>{const r=await scanRepository(root);assert.equal(r.findings.find(f=>f.rule==='no-var').severity,'error');assert.ok(!r.findings.some(f=>f.rule==='no-console'));assert.equal(r.externalChecks.find(c=>c.type==='lint').status,'Untested');}));
test('executable lint and formatter configs are discovered without being executed',()=>fixture({
 'eslint.config.cjs':"require('node:fs').writeFileSync('DO_NOT_CREATE','x'); module.exports=[];\n",
 'prettier.config.cjs':"throw new Error('DO_NOT_EXECUTE');\n",
 'app.ts':'export const value=1;\n',
},async root=>{const r=await scanRepository(root);assert.ok(r.policy.sources.some(s=>s.kind==='Executable ESLint configuration'));assert.ok(r.policy.sources.some(s=>s.kind==='Executable Prettier configuration'));assert.ok(r.externalChecks.some(c=>c.type==='format'));await assert.rejects(fs.stat(path.join(root,'DO_NOT_CREATE')));}));
test('nested standards never disable root checks globally and require actual scoped tools',()=>fixture({
 '.eslintrc.json':'{"rules":{"no-var":"error"}}',
 'nested/.eslintrc.json':'{"rules":{"no-var":"off"}}',
 'nested/.editorconfig':'root=true\n[*]\nindent_style=tab\n',
 'app.js':'var value=1;\n',
},async root=>{const r=await scanRepository(root);assert.equal(r.findings.find(f=>f.rule==='no-var').severity,'error');assert.ok(r.gaps.some(g=>g.includes('nested ESLint')));assert.ok(r.externalChecks.some(c=>c.type==='format'));}));
test('trusted Prettier respects safe inherited data options and formats proposed changes before review',()=>fixture({
 '.prettierrc.json':'{"semi":false,"singleQuote":true,"plugins":["./do-not-load.cjs"]}',
 '.editorconfig':'root=true\n[*.{ts,tsx}]\nindent_style=space\nindent_size=4\ninsert_final_newline=true\n',
 'do-not-load.cjs':"throw new Error('PLUGIN_MUST_NOT_RUN');\n",
 'app.ts':"export const text = 'hello'\n",
},async root=>{const r=await scanRepository(root);assert.ok(r.policy.gaps.some(g=>g.includes('plugins are not loaded')));const edits=await formatEdits([{file:'app.ts',content:'export const text="hello";'}],r.policy);assert.equal(edits[0].content,"export const text = 'hello'\n");const target=await scanRepository(root,{policy:r.policy,overrides:{'app.ts':edits[0].content}});assert.ok(!target.findings.some(f=>f.file==='app.ts'&&f.rule==='prettier-format'));}));
test('EditorConfig whitespace/newline checks and ignore policies have explicit coverage counts',()=>fixture({
 '.editorconfig':'root=true\n[*.{ts,tsx}]\ninsert_final_newline=true\ntrim_trailing_whitespace=true\nindent_style=space\n',
 '.traverse/standards.json':'{"version":1,"ignore":["fixtures/**"]}',
 'app.ts':'\tconst value=1;  ',
 'fixtures/ignored.ts':'debugger;',
},async root=>{const r=await scanRepository(root);assert.ok(r.findings.some(f=>f.rule==='editorconfig-newline'));assert.ok(r.findings.some(f=>f.rule==='editorconfig-whitespace'));assert.equal(r.coverage.excludedByPolicy,1);assert.equal(r.coverage.scannedFiles,1);assert.ok(!r.findings.some(f=>f.file==='fixtures/ignored.ts'));}));
test('new warnings block migration while pre-existing warning debt is explicit; target errors always block',()=>fixture({
 'app.ts':'console.log("baseline");\n',
},async root=>{const baseline=await scanRepository(root);const same=await scanRepository(root,{policy:baseline.policy,overrides:{'app.ts':'\nconsole.log("baseline");\n'}});const sameGate=compareScans(baseline,same,['app.ts']);assert.equal(sameGate.allowed,true);assert.match(sameGate.status,/baseline warning debt/);const changed=await scanRepository(root,{policy:baseline.policy,overrides:{'app.ts':'console.log("baseline");\nconst endpoint="https://new.example.invalid";\n'}});assert.equal(compareScans(baseline,changed,['app.ts']).allowed,false);const error=await scanRepository(root,{policy:baseline.policy,overrides:{'app.ts':'debugger;\n'}});assert.equal(compareScans(baseline,error,['app.ts']).allowed,false);}));
test('strict team policy can block existing warnings and malformed policies fail closed',()=>fixture({
 '.traverse/standards.json':'{"version":1,"migration":{"failOnExistingWarnings":true}}',
 'app.ts':'console.log("baseline");\n',
},async root=>{const r=await scanRepository(root);assert.equal(compareScans(r,r,[]).allowed,false);await fs.writeFile(path.join(root,'.traverse/standards.json'),'{"version":1,"execute":"danger"}');const invalid=await scanRepository(root);assert.equal(invalid.coverage.complete,false);}));
test('migration proposal retains inherited standards, blocks hardcoded regression and rejects policy weakening',()=>fixture({
 'package.json':'{"dependencies":{"react":"18.2.0"}}',
 '.eslintrc.json':'{"rules":{"no-var":"error"}}',
 'app.ts':'export const ready=true;\n',
},async root=>{const repo={id:'r',commit:'snapshot',dependencies:[{name:'react',file:'package.json'}]};const p=await proposal(root,repo,{changes:[{file:'app.ts',content:'var endpoint="https://new.example.invalid";\n',reason:'fixture'}]});assert.equal(p.standards.comparison.allowed,false);await assert.rejects(applyMigration(p,root,path.join(root,'migrations'),{reviewer:'Owner',commit:'snapshot',confirm:true}),/standards gate/);const weaken=await proposal(root,repo,{changes:[{file:'.eslintrc.json',content:'{"rules":{"no-var":"off"}}',reason:'fixture'}]});assert.equal(weaken.standards.comparison.allowed,false);}));
test('safe migrated source is formatted to baseline style and rechecked in the written isolated branch',()=>fixture({
 'package.json':'{"dependencies":{"react":"18.2.0"}}',
 '.prettierrc.json':'{"semi":false,"singleQuote":true}',
 'app.ts':"export const text = 'before'\n",
},async root=>{const repo={id:'r',commit:'snapshot',dependencies:[{name:'react',file:'package.json'}]};const p=await proposal(root,repo,{changes:[{file:'app.ts',content:'export const text="after";',reason:'fixture'}]});assert.equal(p.standards.comparison.allowed,true);assert.equal(p.changes[0].content,"export const text = 'after'\n");const storage=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-standards-branch-'));try{const applied=await applyMigration(p,root,storage,{reviewer:'Owner',commit:'snapshot',confirm:true});assert.equal(applied.standards.comparison.allowed,true);assert.equal(await fs.readFile(path.join(applied.worktree,'app.ts'),'utf8'),"export const text = 'after'\n");assert.equal(await fs.readFile(path.join(root,'app.ts'),'utf8'),"export const text = 'before'\n");}finally{await fs.rm(storage,{recursive:true,force:true});}}));
test('standards sign-off rescans source and cannot waive new errors through a generic exception',()=>fixture({
 'package.json':'{"dependencies":{"react":"18.2.0"}}',
 'app.ts':'export const ready=true;\n',
},async root=>{const stateRoot=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-standards-state-'));try{const platform=new Platform(stateRoot,{encode:s=>Buffer.from(s),decode:b=>b.toString()},()=>{});const repo={id:'repo',name:'fixture',commit:'snapshot',dependencies:[{name:'react',file:'package.json'}]};platform.store.putRepo(root,repo);const p=await platform.propose(repo.id,{package:'react',version:'19.2.0'});const applied=await platform.apply(p.id,{reviewer:'Owner',commit:repo.commit,confirm:true});await fs.writeFile(path.join(applied.worktree,'app.ts'),'debugger;\n');await assert.rejects(platform.signoff(p.id,{owner:'Owner',rollbackRehearsed:true,exceptions:'fixture exception'}),/Standards sign-off blocked/);}finally{await fs.rm(stateRoot,{recursive:true,force:true});}}));
