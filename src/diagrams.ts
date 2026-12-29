import type {FeatureResult,WorkbenchRepo} from './workbench-types';
export type DiagramKind='Architecture'|'UML classes'|'Database'|'API flow';
export type DiagramNode={id:string;label:string;detail:string[];evidence:string;x:number;y:number;width:number;height:number};
export type DiagramEdge={id:string;from:string;to:string;label:string};
export type Diagram={kind:DiagramKind;nodes:DiagramNode[];edges:DiagramEdge[];gaps:string[];width:number;height:number};
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!)).replace(/\n/g,'&#xa;').replace(/\r/g,'&#xd;');
const wrap=(text:string)=>text.split('\n').flatMap(line=>line.match(/.{1,40}(?:\s|$)|.{1,40}/g)||['']).map(line=>line.trimEnd()).join('\n');
export function createDiagram(kind:DiagramKind,repo:WorkbenchRepo,results:FeatureResult[]):Diagram{
 const nodes:DiagramNode[]=[],edges:DiagramEdge[]=[],gaps=['Static draft — verify with source and owners.',...new Set(results.flatMap(r=>r.gaps||[]))];
 const add=(label:string,detail:string[],evidence:string)=>{const lines=wrap([label,...detail,evidence].join('\n')).split('\n').length;const n={id:'n'+nodes.length,label,detail,evidence,x:0,y:0,width:300,height:Math.max(110,30+lines*19)};nodes.push(n);return n.id;};
 if(kind==='Architecture'){
  const root=add(repo.name,['Repository boundary'],repo.commit);
  const included=results,featureIds=new Map<string,string>(),packageIds=new Map<string,string>();
  for(const r of included){const id=add(r.name,[`${r.evidence.length} files read`,`${r.imports.length} import declarations`],r.evidence[0]?.file||'No readable evidence');featureIds.set(r.id,id);edges.push({id:'e'+edges.length,from:root,to:id,label:'contains'});}
  const normalize=(value:string)=>{const parts:string[]=[];for(const part of value.split('/')){if(part==='..')parts.pop();else if(part&&part!=='.')parts.push(part);}return parts.join('/');};
  for(const r of included)for(const im of r.imports){
   const from=featureIds.get(r.id)!;let to:string|undefined;
   if(im.target.startsWith('.')){const target=normalize(im.file.split('/').slice(0,-1).join('/')+'/'+im.target);const candidates=[target,...['.ts','.tsx','.js','.jsx','/index.ts','/index.tsx','/index.js'].map(ext=>target+ext)];const owner=included.find(other=>other.id!==r.id&&other.evidence.some(e=>candidates.includes(e.file)));if(owner)to=featureIds.get(owner.id);}
   else{const name=im.target.startsWith('@')?im.target.split('/').slice(0,2).join('/'):im.target.split('/')[0];const dep=repo.dependencies.find(d=>d.name===name);if(dep){if(!packageIds.has(name))packageIds.set(name,add(name,[dep.version],`${dep.file}:${dep.line}`));to=packageIds.get(name);}}
   if(to&&!edges.some(e=>e.from===from&&e.to===to))edges.push({id:'e'+edges.length,from,to,label:'imports (static)'});
  }
  if(!results.length)for(const d of repo.dependencies){const id=add(d.name,[d.version],`${d.file}:${d.line}`);edges.push({id:'e'+edges.length,from:root,to:id,label:'declares package'});}
  if(!results.length)gaps.push('Manifest-level view only. Analyze features for structural evidence.');
 }
 if(kind==='UML classes'){
  const declarations=results.flatMap(r=>r.classes);const ids=new Map<string,string[]>();
  for(const c of declarations){const id=add(c.name,[c.kind==='interface'?'«interface»':'«class»',...(c.parent?['extends '+c.parent]:[]),...(c.members||[])],`${c.file}:${c.line}`);ids.set(c.name,[...(ids.get(c.name)||[]),id]);}
  declarations.forEach((c,i)=>{if(c.parent&&ids.get(c.parent)?.length===1)edges.push({id:'e'+edges.length,from:nodes[i].id,to:ids.get(c.parent)![0],label:'extends'});});
  gaps.push('AST class/interface members and inheritance. Runtime associations require owner review.');
 }
 if(kind==='Database'){
  const entities=results.flatMap(r=>r.entities),ids=new Map<string,string[]>();
  for(const e of entities){const id=add(e.name,e.fields||[],`${e.file}:${e.line}`);ids.set(e.name,[...(ids.get(e.name)||[]),id]);}
  entities.forEach((e,i)=>e.refs?.forEach(ref=>{if(ids.get(ref)?.length===1)edges.push({id:'e'+edges.length,from:nodes[i].id,to:ids.get(ref)![0],label:'references'});}));
  gaps.push('Basic SQL CREATE TABLE / REFERENCES and Prisma model blocks only. No live database connection or inferred cardinality.');
 }
 if(kind==='API flow'){
  const routes=results.flatMap(r=>r.routes),files=new Map<string,string>();
  for(const route of routes){if(!files.has(route.file))files.set(route.file,add(route.file,['Route declaration file'],`${route.file}:${route.line}`));const id=add(`${route.method} ${route.path}`,['Endpoint declaration'],`${route.file}:${route.line}`);edges.push({id:'e'+edges.length,from:files.get(route.file)!,to:id,label:'declares'});}
  for(const result of results)for(const call of result.apiCalls||[]){let url=call.url;try{url=new URL(call.url,'https://local.invalid').pathname}catch{}const target=nodes.find(n=>routes.some(r=>r.path===url&&n.label===`${r.method} ${r.path}`));const id=add(call.owner,[`${call.method} ${call.url}`],`${call.file}:${call.line}`);if(target)edges.push({id:'e'+edges.length,from:id,to:target.id,label:'URL match (unverified)'});else gaps.push(`Client call has no exact backend URL match: ${call.file}:${call.line}`);}
  gaps.push('AST client calls and Express endpoints; URL matches are static candidates, not verified runtime traces. Dynamic routes require owner evidence.');
 }
 let rowY=55;for(let i=0;i<nodes.length;i+=3){const row=nodes.slice(i,i+3);row.forEach((n,col)=>{n.x=40+col*370;n.y=rowY;});rowY+=Math.max(...row.map(n=>n.height))+90;}
 if(!nodes.length)gaps.push('No supported declarations were found. Analyze matching feature files; missing structures are never invented.');
 return {kind,nodes,edges,gaps,width:1140,height:Math.max(360,rowY)};
}
export function toDrawio(d:Diagram){return `<?xml version="1.0" encoding="UTF-8"?><mxfile host="Traverse" compressed="false"><diagram id="traverse" name="${esc(d.kind)}"><mxGraphModel grid="1" page="1" pageWidth="1160" pageHeight="${d.height+160}"><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="note" value="${esc(d.kind+' — static draft; '+d.gaps.join(' '))}" style="text;whiteSpace=wrap;html=0;align=left;fontSize=13;" vertex="1" parent="1"><mxGeometry x="40" y="${d.height}" width="1050" height="110" as="geometry"/></mxCell>${d.nodes.map(n=>`<mxCell id="${n.id}" value="${esc([n.label,...n.detail,n.evidence].join('\n'))}" style="rounded=1;whiteSpace=wrap;html=0;fillColor=#faf9f5;strokeColor=#aa533b;fontColor=#302e2a;fontSize=13;align=left;spacing=12;" vertex="1" parent="1"><mxGeometry x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" as="geometry"/></mxCell>`).join('')}${d.edges.map(e=>`<mxCell id="${e.id}" value="${esc(e.label)}" style="edgeStyle=orthogonalEdgeStyle;html=0;endArrow=block;endFill=0;strokeColor=#76726b;" edge="1" parent="1" source="${e.from}" target="${e.to}"><mxGeometry relative="1" as="geometry"/></mxCell>`).join('')}</root></mxGraphModel></diagram></mxfile>`;}
export function toExcalidraw(d:Diagram){
 const base=(id:string,type:string,x:number,y:number,width:number,height:number)=>({id,type,x,y,width,height,angle:0,strokeColor:'#aa533b',backgroundColor:'transparent',fillStyle:'solid',strokeWidth:1,strokeStyle:'solid',roughness:0,opacity:100,groupIds:[],frameId:null,index:null,roundness:null,seed:1,version:1,versionNonce:1,isDeleted:false,boundElements:[],updated:Date.now(),link:null,locked:false});
 const elements:unknown[]=[];
 for(const n of d.nodes){elements.push({...base(n.id,'rectangle',n.x,n.y,n.width,n.height),backgroundColor:'#faf9f5'});const originalText=[n.label,...n.detail,n.evidence].join('\n'),text=wrap(originalText);elements.push({...base(n.id+'-label','text',n.x+12,n.y+12,n.width-24,n.height-24),strokeColor:'#302e2a',text,originalText,fontSize:13,fontFamily:2,textAlign:'left',verticalAlign:'top',containerId:null,autoResize:false,lineHeight:1.25});}
 for(const e of d.edges){const a=d.nodes.find(n=>n.id===e.from)!,b=d.nodes.find(n=>n.id===e.to)!;const horizontal=Math.abs(a.y-b.y)<20;const x=horizontal?(a.x<b.x?a.x+a.width:a.x):a.x+a.width/2,y=horizontal?a.y+a.height/2:a.y+a.height,dx=(horizontal?(a.x<b.x?b.x:b.x+b.width):b.x+b.width/2)-x,dy=(horizontal?b.y+b.height/2:b.y)-y;elements.push({...base(e.id,'arrow',x,y,Math.abs(dx),Math.abs(dy)),points:[[0,0],[dx,dy]],lastCommittedPoint:null,startBinding:null,endBinding:null,startArrowhead:null,endArrowhead:'arrow',elbowed:false});const text=e.label;elements.push({...base(e.id+'-label','text',x+dx/2,y+dy/2,150,20),text,originalText:text,fontSize:11,fontFamily:2,textAlign:'left',verticalAlign:'top',containerId:null,autoResize:true,lineHeight:1.25});}
 const text=d.kind+' — STATIC DRAFT\n'+d.gaps.join('\n');elements.push({...base('notes','text',40,d.height,1050,120),text,originalText:text,fontSize:13,fontFamily:2,textAlign:'left',verticalAlign:'top',containerId:null,autoResize:true,lineHeight:1.25});
 return JSON.stringify({type:'excalidraw',version:2,source:'https://excalidraw.com',elements,appState:{viewBackgroundColor:'#ffffff',gridSize:20},files:{}},null,2);
}
export function diagramMarkdown(d:Diagram,repo:WorkbenchRepo){return `# ${d.kind}: ${repo.name}\n\nCommit reference: ${repo.commit}\n\n${d.gaps.map(g=>'- '+g).join('\n')}\n\n## Nodes\n${d.nodes.map(n=>`- ${n.label}: ${n.detail.join('; ')} — ${n.evidence}`).join('\n')}\n\n## Relationships\n${d.edges.map(e=>`- ${d.nodes.find(n=>n.id===e.from)?.label} → ${d.nodes.find(n=>n.id===e.to)?.label}: ${e.label}`).join('\n')}`;}
