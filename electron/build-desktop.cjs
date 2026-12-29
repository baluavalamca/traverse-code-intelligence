const esbuild=require('esbuild');
const path=require('node:path');
const fs=require('node:fs/promises');
async function build(){
 const root=path.join(__dirname,'..'),out=path.join(root,'desktop');await fs.mkdir(out,{recursive:true});
 for(const name of ['main','feature-worker'])await esbuild.build({entryPoints:[path.join(__dirname,name+'.cjs')],outfile:path.join(out,name+'.cjs'),bundle:true,platform:'node',target:'node22',format:'cjs',external:['electron','playwright-core'],logLevel:'warning'});
 await fs.copyFile(path.join(__dirname,'preload.cjs'),path.join(out,'preload.cjs'));
 console.log('Bundled desktop main, worker and preload');
}
build().catch(error=>{console.error(error.message);process.exitCode=1});
