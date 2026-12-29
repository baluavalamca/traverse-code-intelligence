const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');
fs.mkdirSync(path.join(root,'public','excalidraw','fonts'),{recursive:true});
fs.cpSync(path.join(root,'node_modules','@excalidraw','excalidraw','dist','prod','fonts'),path.join(root,'public','excalidraw','fonts'),{recursive:true});
console.log('Copied offline Excalidraw fonts');
