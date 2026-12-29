const {app,BrowserWindow}=require('electron');
const fs=require('node:fs/promises');const os=require('node:os');const path=require('node:path');
process.env.NODE_ENV='test';process.env.TRAVERSE_TEST_DATA_DIR=require('node:fs').mkdtempSync(path.join(os.tmpdir(),'traverse-smoke-'));
app.setPath('userData',process.env.TRAVERSE_TEST_DATA_DIR);
app.disableHardwareAcceleration();require(process.env.TRAVERSE_USE_BUNDLE?'../desktop/main.cjs':'./main.cjs');
app.whenReady().then(async()=>{const win=BrowserWindow.getAllWindows()[0]||await new Promise(resolve=>app.once('browser-window-created',(_event,window)=>resolve(window)));try{
 if(win.webContents.isLoading())await new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
 const result=await win.webContents.executeJavaScript(`({title:document.title,bridge:typeof window.desktop?.analyze,node:typeof require,heading:document.querySelector('h1')?.textContent,width:innerWidth,scroll:document.documentElement.scrollWidth})`);
 if(result.bridge!=='function'||result.node!=='undefined'||!result.heading)throw Error(JSON.stringify(result));
 await new Promise(resolve=>setTimeout(resolve,700));await fs.writeFile(path.join(__dirname,'../'+(process.env.TRAVERSE_SMOKE_PAGE||'desktop')+'-preview.png'),(await win.webContents.capturePage()).toPNG());
 console.log(JSON.stringify(result));win.destroy();app.quit();
}catch(error){console.error(error);win.destroy();app.exit(1)}});
