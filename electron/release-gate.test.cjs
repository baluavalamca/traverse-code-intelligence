const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {gate,sourceHash,hash,required}=require('../scripts/release-gate.cjs');
test('production evidence fails closed for missing, stale, altered or unbound reports',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'traverse-gate-'));
 try{
  for(const name of ['electron','src'])fs.mkdirSync(path.join(root,name));
  fs.writeFileSync(path.join(root,'src','app.ts'),'export const ready=true;');
  fs.writeFileSync(path.join(root,'package.json'),'{"version":"fixture"}');
  fs.writeFileSync(path.join(root,'package-lock.json'),'fixture');
  fs.writeFileSync(path.join(root,'review.md'),'Fixture review evidence only; this is not a real production approval.');
  const approval={version:'fixture',lockSHA256:hash(path.join(root,'package-lock.json')),sourceSHA256:sourceHash(root),gates:{}};
  assert.equal(gate(approval,root).length,required.length);
  for(const key of required)approval.gates[key]={status:'Pass',owner:'Fixture',reviewedAt:new Date().toISOString(),report:'review.md',sha256:hash(path.join(root,'review.md'))};
  assert.deepEqual(gate(approval,root),[]);
  approval.gates.independentSecurityReview.reviewedAt='2000-01-01';
  assert.ok(gate(approval,root).some(p=>p.includes('within 30 days')));
  approval.gates.representativeLoad.report='../outside.md';
  assert.ok(gate(approval,root).some(p=>p.includes('outside')));
  fs.writeFileSync(path.join(root,'src','app.ts'),'changed');
  assert.ok(gate(approval,root).includes('Application source changed'));
  fs.appendFileSync(path.join(root,'review.md'),' altered');
  assert.ok(gate(approval,root).some(p=>p.includes('content changed')));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
