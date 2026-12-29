const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {scanRepository,compareScans,reportMarkdown}=require('./standards.cjs');
const {proposal,applyMigration}=require('./migrations.cjs');
async function fixture(files,action){const root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-sql-design-'));try{for(const [file,text]of Object.entries(files)){await fs.mkdir(path.dirname(path.join(root,file)),{recursive:true});await fs.writeFile(path.join(root,file),text);}return await action(root);}finally{await fs.rm(root,{recursive:true,force:true});}}

test('SQL inventory lists procedures, quoted views, functions and tables without commented/string declarations',()=>fixture({
 'db/schema.sql':`-- CREATE PROCEDURE fake AS SELECT * FROM t;
CREATE TABLE dbo.users(id INT);
GO
CREATE OR ALTER PROCEDURE dbo.get_users @id INT AS BEGIN SELECT id FROM dbo.users WHERE id=@id; END;
GO
CREATE VIEW dbo.[User View] AS SELECT id FROM dbo.users;
GO
CREATE FUNCTION dbo.get_id(@id INT) RETURNS INT AS BEGIN RETURN @id; END;
SELECT 'CREATE VIEW hidden AS SELECT * FROM t';`,
},async root=>{const r=await scanRepository(root);assert.equal(r.sql.objects.length,4);for(const kind of ['procedure','view','function','table'])assert.ok(r.sql.objects.some(o=>o.kind===kind));assert.equal(r.sql.objects.find(o=>o.kind==='procedure').line,4);assert.ok(!r.sql.objects.some(o=>/fake|hidden/.test(o.name)));assert.ok(r.externalChecks.some(c=>c.type==='sql-test'));}));

test('SQL checks distinguish COUNT and multiplication, outer write predicates, and withhold SQL credentials',()=>fixture({
 'db/check.sql':`SELECT COUNT(*) FROM users;
SELECT quantity * price FROM orders;
SELECT TOP (10) * FROM users;
UPDATE users SET score=(SELECT id FROM scores WHERE id=1);
DELETE FROM users WHERE id=@id;
CREATE LOGIN test_user WITH PASSWORD='fixture-private-password';`,
},async root=>{const r=await scanRepository(root);assert.equal(r.findings.filter(f=>f.rule==='sql-select-star').length,1);assert.equal(r.findings.filter(f=>f.rule==='sql-unbounded-write').length,1);assert.ok(r.findings.some(f=>f.rule==='hardcoded-secret'));assert.ok(!JSON.stringify(r).includes('fixture-private-password'));assert.ok(!reportMarkdown(r).includes('fixture-private-password'));}));

test('embedded query inventory resolves local literals and flags dynamic SQL and loop access',()=>fixture({
 'src/repositories/users.ts':"const query='SELECT id FROM users WHERE id=$1';\nfor(const id of ids){db.query(query,[id]);}\ndb.query('SELECT id FROM users WHERE name=' + input);\nconst count=`SELECT COUNT(*) FROM users`;\ndb.query(queryTextFromElsewhere);\n",
 'src/other.py':'# "SELECT * FROM fake"\nquery = "SELECT id FROM users WHERE id = %s"\n',
},async root=>{const r=await scanRepository(root);assert.equal(r.sql.queries.length,4);assert.ok(r.findings.some(f=>f.rule==='sql-dynamic-query'));assert.ok(r.findings.some(f=>f.rule==='design-query-in-loop'));assert.ok(r.sql.queries.some(q=>q.parameterized));assert.ok(r.gaps.some(g=>g.includes('unresolved database-call')));assert.ok(r.gaps.some(g=>g.includes('lexical host extraction')));assert.ok(r.design.observations.some(o=>o.kind==='Data-access boundary candidate'));}));

test('PostgreSQL dollar-quoted routine body has inventory and checks without false string declarations',()=>fixture({
 'db/function.sql':"CREATE FUNCTION public.all_ids() RETURNS SETOF integer LANGUAGE sql AS $$ SELECT * FROM public.users; $$;\n",
},async root=>{const r=await scanRepository(root);assert.equal(r.sql.objects[0].name,'public.all_ids');assert.ok(r.findings.some(f=>f.rule==='sql-select-star'));assert.ok(r.sql.coverage.lexicalQueries>0);}));

test('duplicate SQL shapes and implementation bodies are reviewable reuse groups with evidence',()=>fixture({
 '.traverse/standards.json':JSON.stringify({version:1,sql:{duplicateThreshold:2},design:{minDuplicateTokens:20}}),
 'a.ts':"export function normalize(value){const result=value.trim();if(result.length===0){throw new Error('empty');}return result.toLowerCase();}\ndb.query('SELECT id FROM users WHERE id=10');",
 'b.ts':"export function normalize(value){const result=value.trim();if(result.length===0){throw new Error('missing');}return result.toLowerCase();}\ndb.query('SELECT id FROM users WHERE id=20');",
},async root=>{const r=await scanRepository(root);assert.equal(r.sql.reuse.length,1);assert.equal(r.design.reuse.length,1);assert.equal(r.sql.reuse[0].occurrences.length,2);assert.ok(r.findings.some(f=>f.rule==='design-duplicate-implementation'));}));

test('design checks find cycles, UI persistence and configured layer violations, not naming-based certification',()=>fixture({
 '.traverse/standards.json':JSON.stringify({version:1,design:{forbiddenDependencies:[{from:'src/domain/**',to:'src/ui/**'}]}}),
 'src/domain/a.ts':"import {b} from '../ui/b'; export const a=true;",
 'src/ui/b.ts':"import {a} from '../domain/a'; export const b=true;",
 'src/components/Page.tsx':"export function Page(){db.query('SELECT id FROM users'); return null;}",
},async root=>{const r=await scanRepository(root);for(const rule of ['design-import-cycle','design-layer-boundary','design-ui-data-access'])assert.ok(r.findings.some(f=>f.rule===rule),rule);assert.match(r.design.note,/No design pattern is certified/);}));

test('SQLFluff dialect and SQL team policy are inherited without executing configuration',()=>fixture({
 '.sqlfluff':'[sqlfluff]\ndialect = tsql\n',
 '.traverse/standards.json':JSON.stringify({version:1,sql:{requireSchemaQualification:true,requireNoCount:true}}),
 'db/proc.sql':'CREATE PROC dbo.good AS SET NOCOUNT ON; SELECT id FROM users;\nGO\nCREATE PROC get_users AS SELECT id FROM users;\n',
},async root=>{const r=await scanRepository(root);assert.equal(r.policy.sql.dialect,'tsql');assert.ok(r.findings.some(f=>f.rule==='sql-schema-qualification'));assert.equal(r.findings.filter(f=>f.rule==='sql-nocount').length,1);assert.ok(r.policy.sources.some(s=>s.file==='.sqlfluff'));assert.equal(r.externalChecks.find(c=>c.type==='sql-lint').status,'Untested');}));

test('comment-prefixed SQL is inventoried while mutable or shadowed inputs stay explicitly unresolved',()=>fixture({
 'app.ts':"const fixed='/* note */ SELECT id FROM users'; db.query(fixed);\nlet mutable='SELECT id FROM users'; mutable=external; db.query(mutable);\nfunction first(){const q='SELECT id FROM a'; db.query(q);}\nfunction second(){const q='SELECT id FROM b'; db.query(q);}\n",
},async root=>{const r=await scanRepository(root);assert.ok(r.sql.queries.some(q=>q.owner==='db.query'));assert.equal(r.gaps.filter(g=>g.includes('unresolved database-call')).length,3);}));

test('migration blocks new unsafe SQL, object removal and parameter/return-contract changes',()=>fixture({
 'db/proc.sql':'CREATE PROC dbo.get_user @id INT AS SELECT id FROM dbo.users WHERE id=@id;\n',
},async root=>{const baseline=await scanRepository(root);const changed=await scanRepository(root,{policy:baseline.policy,overrides:{'db/proc.sql':'CREATE PROC dbo.get_user @id VARCHAR(30) AS SELECT id FROM dbo.users WHERE id=@id;\n'}});assert.equal(compareScans(baseline,changed,['db/proc.sql']).allowed,false);const removed=await scanRepository(root,{policy:baseline.policy,overrides:{'db/proc.sql':'-- removed\n'}});assert.ok(compareScans(baseline,removed,['db/proc.sql']).added.some(f=>f.rule==='sql-contract-change'));const repo={id:'r',commit:'snapshot',dependencies:[]};const p=await proposal(root,repo,{changes:[{file:'db/proc.sql',content:'DELETE FROM dbo.users;',reason:'unsafe fixture'}]});assert.equal(p.standards.comparison.allowed,false);await assert.rejects(applyMigration(p,root,path.join(root,'migrations'),{reviewer:'Owner',commit:'snapshot',confirm:true}),/standards gate/);}));

test('body-only safe SQL migration preserves contract and is rechecked in an isolated branch',()=>fixture({
 'db/proc.sql':'CREATE PROC dbo.get_user @id INT AS SELECT id FROM dbo.users WHERE id=@id;\n',
},async root=>{const repo={id:'r',commit:'snapshot',dependencies:[]},text='CREATE PROC dbo.get_user @id INT AS SELECT id FROM dbo.users WHERE id=@id AND active=1;\n';const p=await proposal(root,repo,{changes:[{file:'db/proc.sql',content:text,reason:'fixture bounded filter'}]});assert.equal(p.standards.comparison.allowed,true);const storage=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-sql-branch-'));try{const applied=await applyMigration(p,root,storage,{reviewer:'Owner',commit:'snapshot',confirm:true});assert.equal(applied.standards.comparison.allowed,true);assert.equal(await fs.readFile(path.join(applied.worktree,'db/proc.sql'),'utf8'),text);assert.notEqual(await fs.readFile(path.join(root,'db/proc.sql'),'utf8'),text);}finally{await fs.rm(storage,{recursive:true,force:true});}}));

test('unclosed SQL tokens make coverage incomplete and block migration',()=>fixture({
 'db/bad.sql':"SELECT id FROM users WHERE name='unclosed",
},async root=>{const r=await scanRepository(root);assert.equal(r.coverage.complete,false);assert.equal(compareScans(r,r,[]).allowed,false);}));

test('unresolved-only database calls still require explicit SQL tool and database verification',()=>fixture({
 'app.ts':'db.query(queryFromRuntime);\n',
},async root=>{const r=await scanRepository(root);assert.equal(r.sql.queries.length,0);assert.ok(r.gaps.some(g=>g.includes('unresolved database-call')));assert.ok(r.externalChecks.some(c=>c.type==='sql-test'&&c.status==='Untested'));assert.ok(compareScans(r,r,[]).requiredExternalChecks.includes('sql-lint'));}));
