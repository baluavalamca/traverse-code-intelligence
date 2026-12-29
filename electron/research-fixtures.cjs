const http=require('node:http');
async function researchFixture({expectedConcurrent=1}={}){
 const waiting=[];
 const calls=[];let active=0,maxActive=0;
 const server=http.createServer(async(req,res)=>{
  if(req.method==='GET'){res.writeHead(405);res.end();return;}
  let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>30000){res.writeHead(413);res.end();return;}}
  let message;try{message=JSON.parse(raw)}catch{res.writeHead(400);res.end();return;}
  calls.push({method:message.method,url:req.url,headers:req.headers,args:message.params?.arguments});
  if(message.method?.startsWith('notifications/')){res.writeHead(202);res.end();return;}
  let result;
  if(message.method==='initialize')result={protocolVersion:message.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'Traverse research fixture',version:'1'}};
  else if(message.method==='tools/list')result={tools:[{name:'microsoft_docs_search',description:'Fixture search. fixture-mcp-secret-123',inputSchema:{type:'object',properties:{query:{type:'string'}},required:['query']},annotations:{readOnlyHint:true}},{name:'browser_run_code',description:'Disallowed execution fixture',inputSchema:{type:'object',properties:{code:{type:'string'}}}}]};
  else if(message.method==='tools/call'){
   active++;maxActive=Math.max(active,maxActive);await new Promise(resolve=>{if(expectedConcurrent===1){setTimeout(resolve,30);return;}const timer=setTimeout(resolve,2000);waiting.push(()=>{clearTimeout(timer);resolve();});if(waiting.length>=expectedConcurrent)while(waiting.length)waiting.shift()();});active--;
   if(typeof message.params.arguments?.query!=='string')result={isError:true,content:[{type:'text',text:'Query required'}]};
   else result={content:[{type:'text',text:JSON.stringify({results:[{title:'SQL migration contract guidance',contentUrl:'https://learn.microsoft.com/azure/architecture/patterns/strangler-fig',content:'Review SQL procedure parameters and output contracts. Use a compatibility boundary and incremental migration gates. fixture-mcp-secret-123'}]})}]};
  }else result={};
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:message.id,result}));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const page=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Traverse browser fixture</title><style>body{font:16px system-ui;margin:24px;background:#faf9f5;color:#302e2a}input,button{font:inherit;padding:10px;max-width:100%;box-sizing:border-box}label{display:grid;gap:8px;max-width:320px}</style></head><body><h1>Migration fixture</h1><label>Search<input aria-label="Search"></label><button onclick="document.querySelector('h1').textContent='Orders found'">Search</button></body></html>`)});
 await new Promise(resolve=>page.listen(0,'127.0.0.1',resolve));
 return {endpoint:'http://127.0.0.1:'+server.address().port+'/mcp',page:'http://127.0.0.1:'+page.address().port,calls,get maxActive(){return maxActive},close:()=>Promise.all([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>page.close(resolve))])};
}
module.exports={researchFixture};
