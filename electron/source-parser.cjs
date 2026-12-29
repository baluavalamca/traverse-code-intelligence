const {parentPort,workerData}=require('node:worker_threads');
const fs=require('node:fs/promises');
const path=require('node:path');
const ts=require('typescript');
const {Parser}=require('node-sql-parser');

function parseCode(file,text){
 const tree=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,/\.[jt]sx$/.test(file)?ts.ScriptKind.TSX:/\.jsx?$/.test(file)?ts.ScriptKind.JS:ts.ScriptKind.TS);
 const classes=[],routes=[],imports=[],screens=[],calls=[],apiCalls=[],gaps=[];
 const at=node=>({file,line:tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1});
 const literal=node=>node&&(ts.isStringLiteralLike(node)?node.text:null);
 function visit(node,owner='module'){
  let nextOwner=owner;
  if((ts.isFunctionDeclaration(node)||ts.isMethodDeclaration(node))&&node.name)nextOwner=node.name.getText(tree);
  if(ts.isVariableDeclaration(node)&&node.initializer&&(ts.isArrowFunction(node.initializer)||ts.isFunctionExpression(node.initializer)))nextOwner=node.name.getText(tree);
  if((ts.isClassDeclaration(node)||ts.isInterfaceDeclaration(node))&&node.name){
   const parent=node.heritageClauses?.find(h=>h.token===ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression.getText(tree)||null;
   const members=node.members.map(m=>m.name?m.name.getText(tree)+(ts.isMethodDeclaration(m)||ts.isMethodSignature(m)?'()':m.type?': '+m.type.getText(tree):''):'').filter(Boolean);
   classes.push({name:node.name.text,parent,kind:ts.isInterfaceDeclaration(node)?'interface':'class',members,...at(node)});
  }
  if(ts.isImportDeclaration(node)&&literal(node.moduleSpecifier))imports.push({target:literal(node.moduleSpecifier),symbols:node.importClause?.getText(tree)||'',...at(node)});
  if(ts.isCallExpression(node)){
   const expr=node.expression,call=expr.getText(tree),target=literal(node.arguments[0]);
   if(ts.isIdentifier(expr)&&expr.text==='require'&&target)imports.push({target,symbols:'require',...at(node)});
   if(ts.isPropertyAccessExpression(expr)&&['get','post','put','patch','delete','options','head','use'].includes(expr.name.text)&&target){
    const receiver=expr.expression.getText(tree);
    if(/(?:app|router|server)$/i.test(receiver)||/Router/.test(receiver))routes.push({method:expr.name.text.toUpperCase(),path:target,handler:node.arguments.length>1?node.arguments[node.arguments.length-1].getText(tree).slice(0,140):'unknown',...at(node)});
   }
   if(target&&(call==='fetch'||/^(?:axios|client|http)\.(?:get|post|put|patch|delete)$/.test(call)))apiCalls.push({owner,url:target,method:call==='fetch'?'FETCH':call.split('.').pop().toUpperCase(),...at(node)});
   calls.push({owner,target:call,...at(node)});
  }
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const tag=node.tagName.getText(tree);
   if(tag==='Route'){const attr=name=>{const a=node.attributes.properties.find(a=>ts.isJsxAttribute(a)&&a.name.getText(tree)===name);return a?.initializer?(ts.isStringLiteral(a.initializer)?a.initializer.text:a.initializer.getText(tree)):null;};screens.push({name:attr('element')||attr('component')||owner,path:attr('path')||'(dynamic)',...at(node)});}
   else if(/^[A-Z]/.test(owner)&&!screens.some(s=>s.name===owner))screens.push({name:owner,path:'(component; route unresolved)',...at(node)});
  }
  ts.forEachChild(node,child=>visit(child,nextOwner));
 }
 visit(tree);
 for(const d of tree.parseDiagnostics)gaps.push(`Syntax diagnostic ${file}:${tree.getLineAndCharacterOfPosition(d.start||0).line+1}: ${ts.flattenDiagnosticMessageText(d.messageText,' ')}`);
 return {classes,routes,imports,screens,calls,apiCalls,gaps};
}

function parseSchema(file,text){
 const entities=[],gaps=[];
 if(/\.sql$/i.test(file)){
  let ast,parseError;for(const database of ['Postgresql','MySQL','SQLite']){try{ast=new Parser().astify(text,{database});break;}catch(e){parseError=e.message;}}
  if(!ast){gaps.push(`Unsupported SQL syntax in ${file}: ${String(parseError).slice(0,180)}`);return {entities,gaps};}
  for(const statement of Array.isArray(ast)?ast:[ast])if(statement?.type==='create'&&statement.keyword==='table'){
   const fields=[],refs=[];
   for(const def of statement.create_definitions||[]){if(def.resource==='column'){const name=def.column?.column?.expr?.value||def.column?.column||'column';fields.push(`${name} ${def.definition?.dataType||''}${def.primary_key?' PRIMARY KEY':''}`);}const ref=def.reference_definition;if(ref?.table?.[0]?.table)refs.push(ref.table[0].table);}
   entities.push({name:statement.table?.[0]?.table||'table',fields,refs,file,line:1,locationAccuracy:'statement location unavailable'});
  }
 }
 if(/\.prisma$/i.test(file)){
  const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,text),tokens=[];
  for(let kind=scanner.scan();kind!==ts.SyntaxKind.EndOfFileToken;kind=scanner.scan())tokens.push({kind,text:scanner.getTokenText(),start:scanner.getTokenPos()});
  for(let i=0;i<tokens.length;i++)if(tokens[i].text==='model'&&tokens[i+1]?.kind===ts.SyntaxKind.Identifier&&tokens[i+2]?.text==='{'){
   let end=i+3,depth=1;for(;end<tokens.length;end++){if(tokens[end].text==='{')depth++;if(tokens[end].text==='}'){depth--;if(!depth)break;}}
   if(depth){gaps.push(`Unclosed Prisma model in ${file}`);continue;}
   const rows=new Map();for(const token of tokens.slice(i+3,end)){const line=text.slice(0,token.start).split('\n').length;if(!rows.has(line))rows.set(line,[]);rows.get(line).push(token.text);}
   entities.push({name:tokens[i+1].text,fields:[...rows.values()].map(parts=>parts.join(' ')),refs:[],file,line:text.slice(0,tokens[i].start).split('\n').length});i=end;
  }
  const names=new Set(entities.map(e=>e.name));for(const e of entities)e.refs=e.fields.flatMap(field=>names.has(field.split(' ')[1])?[field.split(' ')[1]]:[]);
 }
 return {entities,gaps};
}

async function inspectFeature(root,feature){
 const result={id:feature.id,name:feature.name,classes:[],entities:[],routes:[],imports:[],screens:[],calls:[],apiCalls:[],evidence:[],gaps:[],finished:null};
 const paths=feature.paths,limit=120;let bytes=0;
 for(const file of paths.slice(0,limit)){
  const full=path.resolve(root,file);if(!full.startsWith(path.resolve(root)+path.sep)){result.gaps.push(`Outside-root path omitted: ${file}`);continue;}
  try{
   const stat=await fs.lstat(full);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>256000){result.gaps.push(`Skipped oversized or nonregular file: ${file}`);continue;}
   const real=await fs.realpath(full),realRoot=await fs.realpath(root);if(!real.startsWith(realRoot+path.sep)){result.gaps.push(`Outside-root target omitted: ${file}`);continue;}
   if(bytes+stat.size>2000000){result.gaps.push(`2 MB feature read budget reached; remaining files omitted after ${result.evidence.length} files`);break;}bytes+=stat.size;
   const text=await fs.readFile(full,'utf8');
   if(/\.[jt]sx?$/.test(file)){const parsed=parseCode(file,text);for(const key of ['classes','routes','imports','screens','calls','apiCalls','gaps'])result[key].push(...parsed[key]);}
   else if(/\.(sql|prisma)$/i.test(file)){const parsed=parseSchema(file,text);result.entities.push(...parsed.entities);result.gaps.push(...parsed.gaps);}
   else result.gaps.push(`No parser registered: ${file}`);
   result.evidence.push({file,bytes:stat.size});
  }catch(error){result.gaps.push(`Unable to read ${file}: ${error.code||'read error'}`);}
 }
 if(paths.length>limit)result.gaps.push(`${paths.length-limit} files omitted by the ${limit} file feature read limit`);
 result.gaps.push('Static syntax analysis; computed routes, reflection and runtime dispatch remain unresolved. SQL location references are approximate.');
 result.coverage={candidateFiles:paths.length,readFiles:result.evidence.length,omittedFiles:paths.length-result.evidence.length,bytesRead:bytes};result.finished=new Date().toISOString();return result;
}
if(parentPort)inspectFeature(workerData.root,workerData.feature).then(result=>parentPort.postMessage({result})).catch(error=>parentPort.postMessage({error:error.message}));
module.exports={inspectFeature,parseCode,parseSchema};
