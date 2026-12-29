const ts=require('typescript');
const path=require('node:path');
const {minimatch}=require('minimatch');
const {hash,CODE_FILE}=require('./sql-audit.cjs');

function auditDesign(inputs,policy){
  const findings=[],observations=[],reuse=[],gaps=[],modules=[],implementations=new Map(),files=new Set(inputs.filter(i=>CODE_FILE.test(i.file)).map(i=>i.file));
  function add(rule,file,line,subject,message,remediation){const severity=policy.rules[rule];if(!severity||severity==='off')return;findings.push({id:`${rule}:${file}:${subject}`,rule,severity,file,line,column:1,subject,message,remediation,reviewRequired:true});}
  function resolve(file,target){if(!target.startsWith('.'))return null;const base=path.posix.normalize(path.posix.join(path.posix.dirname(file),target));return [base,...['.ts','.tsx','.js','.jsx','.mts','.cts','.mjs','.cjs','/index.ts','/index.tsx','/index.js'].map(ext=>base+ext)].find(candidate=>files.has(candidate))||null;}
  for(const {file,text}of inputs.filter(i=>CODE_FILE.test(i.file))){
    const tree=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,/\.[jt]sx$/i.test(file)?ts.ScriptKind.TSX:/\.[cm]?js$/i.test(file)?ts.ScriptKind.JS:ts.ScriptKind.TS),imports=[],dbCalls=[],functions=[];
    const line=node=>tree.getLineAndCharacterOfPosition(node.getStart(tree)).line+1;
    function visit(node){
      if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier))imports.push({target:node.moduleSpecifier.text,line:line(node),typeOnly:!!node.importClause?.isTypeOnly});
      if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='require'&&ts.isStringLiteral(node.arguments[0]||{}))imports.push({target:node.arguments[0].text,line:line(node),typeOnly:false});
      if(ts.isCallExpression(node)&&/(?:^|\.)(?:query|execute|executeQuery|raw|\$queryRaw(?:Unsafe)?)$/i.test(node.expression.getText(tree)))dbCalls.push({line:line(node),name:node.expression.getText(tree)});
      if((ts.isFunctionDeclaration(node)||ts.isMethodDeclaration(node)||ts.isArrowFunction(node)||ts.isFunctionExpression(node))&&node.body){
        const owner=node.name?.getText(tree)||(ts.isVariableDeclaration(node.parent)?node.parent.name.getText(tree):`anonymous@${line(node)}`),length=tree.getLineAndCharacterOfPosition(node.end).line-line(node)+2;
        functions.push({name:owner,line:line(node),length});
        if(length>policy.design.maxFunctionLines)add('design-large-function',file,line(node),owner,`Function spans ${length} lines; exceeds the ${policy.design.maxFunctionLines}-line review threshold`,'Separate responsibilities using existing domain abstractions; retain tests and public contracts.');
        const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,node.body.getText(tree)),shape=[];
        for(let kind=scanner.scan();kind!==ts.SyntaxKind.EndOfFileToken;kind=scanner.scan())shape.push(kind===ts.SyntaxKind.StringLiteral||kind===ts.SyntaxKind.NumericLiteral?'literal':scanner.getTokenText());
        if(shape.length>=policy.design.minDuplicateTokens){const signature=hash(shape.join(' '));if(!implementations.has(signature))implementations.set(signature,[]);implementations.get(signature).push({file,line:line(node),name:owner});}
      }
      ts.forEachChild(node,visit);
    }
    visit(tree);
    const edges=imports.map(i=>({...i,resolved:resolve(file,i.target)}));
    if(imports.length>policy.design.maxModuleImports)add('design-module-coupling',file,imports[0]?.line||1,'module',`${imports.length} imports exceed the module coupling threshold`,'Review responsibility boundaries; use existing interfaces instead of adding a general-purpose shared module.');
    for(const edge of edges){
      if(edge.target.startsWith('.')&&!edge.resolved)gaps.push(`${file}:${edge.line}: local import unresolved; aliases, extensions or dynamic resolution need the repository build`);
      for(const boundary of policy.design.forbiddenDependencies)if(minimatch(file,boundary.from,{dot:true})&&minimatch(edge.resolved||edge.target,boundary.to,{dot:true}))add('design-layer-boundary',file,edge.line,`${boundary.from} -> ${boundary.to}`,'Import violates a configured architecture boundary','Move the dependency behind the established application/domain interface; do not weaken the boundary policy.');
    }
    if(dbCalls.length&&/(?:^|\/)(?:pages|screens|components|views)\//i.test(file)&&!/(?:repository|data-access)/i.test(file))add('design-ui-data-access',file,dbCalls[0].line,'data-access','A UI-layer file calls a database-shaped API directly','Review the framework context: move persistence behind existing services/repositories when this is a client UI. Server components may be intentional.');
    if(dbCalls.length&&/(?:repository|repositories|data-access|dao)(?:\/|\.)/i.test(file))observations.push({kind:'Data-access boundary candidate',file,line:dbCalls[0].line,note:'Database-shaped calls occur in a named persistence module. Naming and static calls do not prove Repository-pattern correctness.'});
    if(/(?:adapter|factory|strategy)(?:\/|\.)/i.test(file))observations.push({kind:'Named pattern candidate',file,line:1,note:'Pattern-like module name found; verify responsibilities, substitutability and tests before accepting the pattern.'});
    modules.push({file,imports:edges,functions:functions.length,dbCalls:dbCalls.length});
  }
  // Iterative DFS avoids overflowing the host stack on a long import chain.
  const graph=new Map(modules.map(m=>[m.file,m.imports.filter(i=>!i.typeOnly&&i.resolved)])),state=new Map(),reported=new Set();
  for(const start of graph.keys()){
    if(state.has(start))continue;const stack=[{file:start,index:0}];state.set(start,1);
    while(stack.length){const frame=stack.at(-1),edges=graph.get(frame.file)||[];if(frame.index>=edges.length){state.set(frame.file,2);stack.pop();continue;}const edge=edges[frame.index++];if(state.get(edge.resolved)===1){const cycle=stack.slice(stack.findIndex(s=>s.file===edge.resolved)).map(s=>s.file),key=[...cycle].sort().join('|');if(!reported.has(key)){reported.add(key);add('design-import-cycle',frame.file,edge.line,key,'Static local imports form a dependency cycle','Break the cycle using the established dependency direction or interface boundary; validate initialization behavior.');observations.push({kind:'Import cycle',file:frame.file,line:edge.line,note:cycle.join(' → ')+' → '+edge.resolved});}}else if(!state.has(edge.resolved)){state.set(edge.resolved,1);stack.push({file:edge.resolved,index:0});}}
  }
  for(const [signature,matches]of implementations)if(new Set(matches.map(m=>m.file)).size>=policy.design.duplicateThreshold){reuse.push({id:signature,kind:'Repeated implementation candidate',occurrences:matches,note:'Bodies match after string/number normalization; identifiers remain significant. Equivalent intent and safe abstraction require review.'});const first=matches[0];add('design-duplicate-implementation',first.file,first.line,signature.slice(0,12),`Implementation shape repeated across ${new Set(matches.map(m=>m.file)).size} files`,'Reuse an existing implementation only after confirming domain meaning, ownership and test contracts. Do not extract unrelated similarities.');}
  return {findings,observations,reuse,gaps:[...new Set(gaps)],coverage:{modules:modules.length,localImportEdges:modules.reduce((n,m)=>n+m.imports.filter(i=>i.resolved).length,0),functions:modules.reduce((n,m)=>n+m.functions,0)},note:'Heuristic architecture/reuse review for JS/TS. No design pattern is certified by naming, similarity or static syntax alone.'};
}
module.exports={auditDesign};
