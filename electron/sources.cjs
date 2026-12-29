// Fixed vendor-owned endpoints. No source code, prompts, credentials, or repository paths leave the machine.
const catalogs={
 react:[['API docs','https://react.dev/reference/react'],['Blog','https://react.dev/blog'],['Code / releases API','https://api.github.com/repos/facebook/react/releases/latest']],
 typescript:[['API docs','https://www.typescriptlang.org/docs/'],['Blog','https://devblogs.microsoft.com/typescript/'],['Code / releases API','https://api.github.com/repos/microsoft/TypeScript/releases/latest']],
 vite:[['API docs','https://vite.dev/guide/api-javascript'],['Blog','https://vite.dev/blog/'],['Code / releases API','https://api.github.com/repos/vitejs/vite/releases/latest']],
 express:[['API docs','https://expressjs.com/en/5x/api.html'],['Code / releases API','https://api.github.com/repos/expressjs/express/releases/latest']],
 electron:[['API docs','https://www.electronjs.org/docs/latest/api/app'],['Blog','https://www.electronjs.org/blog'],['Code / releases API','https://api.github.com/repos/electron/electron/releases/latest']],
 zod:[['API docs','https://zod.dev/api'],['Code / releases API','https://api.github.com/repos/colinhacks/zod/releases/latest']]
};
function sourceCatalog(names){return [...new Set(names)].filter(n=>catalogs[n]).flatMap(name=>catalogs[name].map(([kind,url])=>({package:name,kind,url})));}
async function checkSource(source,fetcher=fetch,signal){
 const checkedAt=new Date().toISOString();
 try{
  let url=source.url,response;const allowed=new Set(sourceCatalog(Object.keys(catalogs)).map(s=>new URL(s.url).hostname));
  for(let redirect=0;redirect<4;redirect++){
   const parsed=new URL(url);if(parsed.protocol!=='https:'||!allowed.has(parsed.hostname)||parsed.username||parsed.password||parsed.port)throw Error('Redirect outside approved official hosts');
   response=await fetcher(url,{redirect:'manual',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000),headers:{'User-Agent':'Traverse-Local-Workbench','Accept':parsed.hostname==='api.github.com'?'application/vnd.github+json':'text/html'}});
   if(response.status>=300&&response.status<400){const next=response.headers.get('location');await response.body?.cancel();if(!next)throw Error('Redirect without location');url=new URL(next,url).href;continue;}break;
  }
  if(!response?.ok)throw Error(`HTTP ${response?.status??'no response'}`);
  const reader=response.body?.getReader();if(!reader)throw Error('Empty response');let total=0,chunks=[];
  while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>128000){chunks.push(value.slice(0,Math.max(0,128000-(total-value.byteLength))));await reader.cancel();break;}chunks.push(value);}
  const body=Buffer.concat(chunks).toString('utf8');let title='',release=null;
  if(new URL(url).hostname==='api.github.com'){const data=JSON.parse(body);title=String(data.name||data.tag_name||'Release response');release={tag:String(data.tag_name||''),publishedAt:data.published_at||null,notes:String(data.body||'').slice(0,12000),url:data.html_url||url};}
  else title=(body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]||'Official page responded').replace(/&amp;/g,'&').slice(0,160);
  return {...source,resolvedUrl:url,status:'Checked',title,release,checkedAt,headings:new URL(url).hostname==='api.github.com'?[]:[...body.matchAll(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/gi)].slice(0,25).map(m=>m[1].replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').trim()).filter(Boolean),lastModified:response.headers.get('last-modified'),note:'Endpoint and metadata checked. API compatibility and article contents require review.'};
 }catch(error){return {...source,status:'Failed',title:'',release:null,checkedAt,note:error.message};}
}
async function checkSources(names,fetcher=fetch,signal){const sources=sourceCatalog(names),results=new Array(sources.length);let next=0;await Promise.all(Array.from({length:Math.min(3,sources.length)},async()=>{while(next<sources.length){signal?.throwIfAborted();const i=next++;results[i]=await checkSource(sources[i],fetcher,signal);}}));signal?.throwIfAborted();return results;}
module.exports={sourceCatalog,checkSource,checkSources};
