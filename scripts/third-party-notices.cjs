const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const lock=require('../package-lock.json');
const parts=['Traverse third-party notices','Includes installed build-time and runtime packages because build-time packages may be bundled. This inventory does not replace distribution/license review. Electron/Chromium also ship their own license files.'];
let packages=0,texts=0;
for(const [location,entry] of Object.entries(lock.packages).sort(([a],[b])=>a.localeCompare(b))){
 if(!location.startsWith('node_modules/'))continue;
 const directory=path.resolve(root,location);
 if(path.relative(root,directory).startsWith('..')||!fs.existsSync(directory))continue;
 const name=entry.name||location.split('node_modules/').pop();
 parts.push(`\n\n===== ${name} ${entry.version} =====\nDeclared license: ${entry.license||'Unspecified - review required'}`);packages++;
 for(const file of fs.readdirSync(directory).filter(name=>/^(?:licen[cs]e|copying|copyright|notice)(?:[._-].*)?$/i.test(name))){
  const full=path.join(directory,file),stat=fs.lstatSync(full);
  if(!stat.isFile()||stat.size>1048576)continue;
  parts.push(`\n--- ${file} ---\n`+fs.readFileSync(full,'utf8'));texts++;
 }
}
fs.writeFileSync(path.join(root,'THIRD_PARTY_NOTICES.txt'),parts.join('\n'),'utf8');
console.log(JSON.stringify({packages,licenseTexts:texts,file:'THIRD_PARTY_NOTICES.txt'}));
