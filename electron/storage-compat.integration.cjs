const {app,safeStorage}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const assert=require('node:assert/strict');
const {Store}=require('./store.cjs');
app.whenReady().then(async()=>{
 let root;
 try{
  root=await fs.mkdtemp(path.join(os.tmpdir(),'traverse-storage-upgrade-'));
  // Test-only legacy encoding proves previously saved workspaces remain readable.
  const legacy=new Store(root,{encode:s=>safeStorage.encryptString(s),decode:b=>safeStorage.decryptString(b)});
  legacy.state.vault={github:'fixture-storage-secret'};legacy.event('legacy.fixture','workspace');
  const codec={encode:s=>safeStorage.encryptStringAsync(s),decode:async b=>(await safeStorage.decryptStringAsync(b)).result};
  const upgraded=await Store.open(root,codec);assert.equal(upgraded.state.vault.github,'fixture-storage-secret');assert.equal(upgraded.state.events.length,1);
  upgraded.event('async.fixture','workspace');await upgraded.flush();
  const reopened=await Store.open(root,codec);assert.equal(reopened.state.events.length,2);
  assert.ok(!(await fs.readFile(path.join(root,'workspace.enc'))).includes(Buffer.from('fixture-storage-secret')));
  console.log('Legacy OS-encrypted workspace upgrades to async persistence and reopens successfully; plaintext credential absent on disk.');
 }catch(error){console.error(error);process.exitCode=1;}
 finally{if(root)await fs.rm(root,{recursive:true,force:true});app.exit(process.exitCode||0);}
});
