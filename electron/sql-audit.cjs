const ts = require('typescript');
const {Parser} = require('node-sql-parser');
const {createHash} = require('node:crypto');

const SQL_FILE = /\.(?:sql|ddl|psql|tsql)$/i;
const CODE_FILE = /\.[cm]?[jt]sx?$/i;
const EMBEDDED_FILE = /\.(?:py|cs|java|go|rb|php)$/i;
const START = /^\s*(?:select\b|with\s+[\w"`\[]|insert\s+into\b|update\s+[\w"`\[]|delete\s+from\b|merge\s+into\b|(?:create|alter)\s+(?:or\s+(?:replace|alter)\s+)?(?:procedure|proc|function|view|table)\b|exec(?:ute)?\s)/i;
function looksSQL(text){let rest=text.trimStart();for(let i=0;i<16;i++){if(rest.startsWith('--')){const end=rest.indexOf('\n');rest=end<0?'':rest.slice(end+1).trimStart();}else if(rest.startsWith('/*')){const end=rest.indexOf('*/',2);rest=end<0?'':rest.slice(end+2).trimStart();}else break;}return START.test(rest);}
const hash = text => createHash('sha256').update(text).digest('hex');
const at = (text, pos) => {const before=text.slice(0,pos), line=before.split('\n');return {line:line.length,column:line.at(-1).length+1};};

// Retain positions; omit comments and keep literal contents out of returned metadata.
function tokenize(text, offset=0) {
  const tokens=[], gaps=[];let i=0;
  while(i<text.length){
    const start=i,c=text[i];
    if(/\s/.test(c)){i++;continue;}
    if(text.startsWith('--',i)||text.startsWith('//',i)){i=text.indexOf('\n',i);if(i<0)break;continue;}
    if(text.startsWith('/*',i)){let depth=1;i+=2;while(i<text.length&&depth){if(text.startsWith('/*',i)){depth++;i+=2;}else if(text.startsWith('*/',i)){depth--;i+=2;}else i++;}if(depth)gaps.push('Unclosed SQL block comment');continue;}
    if(c==='$'){
      const tag=text.slice(i).match(/^\$(?:[A-Za-z_][\w]*)?\$/)?.[0];
      if(tag){const end=text.indexOf(tag,i+tag.length);if(end<0){gaps.push('Unclosed dollar-quoted SQL body');break;}tokens.push({kind:'body',value:text.slice(i+tag.length,end),start:offset+i,bodyStart:offset+i+tag.length});i=end+tag.length;continue;}
    }
    if(c==="'"){i++;let closed=false;while(i<text.length){if(text[i]==="'"){if(text[i+1]==="'"){i+=2;continue;}i++;closed=true;break;}if(text[i]==='\\'&&text[i+1])i+=2;else i++;}tokens.push({kind:'string',value:'?',contractValue:text.slice(start,i),start:offset+start});if(!closed)gaps.push('Unclosed SQL string literal');continue;}
    if(c==='"'||c==='`'||c==='['){const end=c==='['?']':c;i++;let value='',closed=false;while(i<text.length){if(text[i]===end){if(text[i+1]===end){value+=end;i+=2;continue;}i++;closed=true;break;}value+=text[i++];}tokens.push({kind:'identifier',value,start:offset+start});if(!closed)gaps.push('Unclosed SQL quoted identifier');continue;}
    const word=text.slice(i).match(/^[A-Za-z_@#$][\w@$#]*/)?.[0];
    if(word){tokens.push({kind:'word',value:word,start:offset+start});i+=word.length;continue;}
    const number=text.slice(i).match(/^\d+(?:\.\d+)?/)?.[0];
    if(number){tokens.push({kind:'number',value:'?',contractValue:number,start:offset+start});i+=number.length;continue;}
    tokens.push({kind:'punct',value:c,start:offset+i++});
  }
  return {tokens,gaps};
}
const upper = token => token?.kind==='word'?token.value.toUpperCase():'';
const isName = token => token&&['word','identifier'].includes(token.kind);
function nameAt(tokens,index){let value='',end=index;while(isName(tokens[end])){value+=tokens[end++].value;if(tokens[end]?.value!=='.')break;value+='.';end++;}return {value,end};}
function normalized(tokens){return tokens.map(t=>['string','number','body'].includes(t.kind)?'?':t.kind==='word'?t.value.toLowerCase():t.value).join(' ');}
function splitStatements(tokens){
  const out=[];let start=0,depth=0;
  for(let i=0;i<tokens.length;i++){if(tokens[i].value==='(')depth++;if(tokens[i].value===')')depth--;if((tokens[i].value===';'&&depth===0)||upper(tokens[i])==='GO'){if(i>start)out.push(tokens.slice(start,i));start=i+1;}}
  if(start<tokens.length)out.push(tokens.slice(start));return out;
}

function extractInline(file,text){
  const units=[],gaps=[];
  if(CODE_FILE.test(file)){
    const tree=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,/\.[jt]sx$/i.test(file)?ts.ScriptKind.TSX:/\.[cm]?js$/i.test(file)?ts.ScriptKind.JS:ts.ScriptKind.TS);
    const bindings=new Map(), seen=new Set();
    function queryText(node){
      if(!node)return null;
      if(ts.isStringLiteralLike(node))return {text:node.text,dynamic:false,node};
      if(ts.isTemplateExpression(node))return {text:node.head.text+node.templateSpans.map(s=>' __dynamic__ '+s.literal.text).join(''),dynamic:true,node};
      if(ts.isBinaryExpression(node)&&node.operatorToken.kind===ts.SyntaxKind.PlusToken){const a=queryText(node.left),b=queryText(node.right);if(a||b)return {text:(a?.text||' __dynamic__ ')+(b?.text||' __dynamic__ '),dynamic:true,node};}
      if(ts.isTaggedTemplateExpression(node))return queryText(node.template);
      return null;
    }
    function collect(node){if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&node.initializer&&(node.parent.flags&ts.NodeFlags.Const)){const q=queryText(node.initializer);if(q){if(!bindings.has(node.name.text))bindings.set(node.name.text,[]);bindings.get(node.name.text).push(q);}}ts.forEachChild(node,collect);}collect(tree);
    function add(q,owner,node=q?.node){if(!q||!looksSQL(q.text))return false;const loc=tree.getLineAndCharacterOfPosition(q.node.getStart(tree));let inLoop=false,current=node;while(current){if(ts.isForStatement(current)||ts.isForOfStatement(current)||ts.isForInStatement(current)||ts.isWhileStatement(current)||ts.isDoStatement(current))inLoop=true;if(ts.isCallExpression(current)&&ts.isPropertyAccessExpression(current.expression)&&['map','forEach','flatMap'].includes(current.expression.name.text))inLoop=true;current=current.parent;}if(seen.has(q.node.pos)){const previous=units.find(u=>u.line===loc.line+1&&u.column===loc.character+1);if(previous){previous.inLoop||=inLoop;if(owner!=='SQL literal')previous.owner=owner;}return true;}seen.add(q.node.pos);units.push({...q,node:undefined,file,line:loc.line+1,column:loc.character+1,source:'Inline JS/TS',owner,inLoop});return true;}
    function visit(node){
      if(ts.isCallExpression(node)){
        const call=node.expression.getText(tree),isQuery=/(?:^|\.)(?:query|execute|executeQuery|execSQL|raw|\$queryRaw(?:Unsafe)?|\$executeRaw(?:Unsafe)?|prepare)$/i.test(call);
        if(isQuery){const arg=node.arguments[0],matches=ts.isIdentifier(arg||{})?bindings.get(arg.text):null,q=ts.isIdentifier(arg||{})?(matches?.length===1?matches[0]:null):queryText(arg);if(!add(q,call,node)){const loc=tree.getLineAndCharacterOfPosition(node.getStart(tree));gaps.push(`${file}:${loc.line+1}: unresolved database-call input; runtime/query-builder analysis required`);}}
      }
      if(ts.isTaggedTemplateExpression(node)&&/(?:^|\.)(?:sql|\$queryRaw(?:Unsafe)?|\$executeRaw(?:Unsafe)?)$/i.test(node.tag.getText(tree)))add(queryText(node),node.tag.getText(tree),node);
      if((ts.isStringLiteralLike(node)||ts.isTemplateExpression(node))&&!(ts.isBinaryExpression(node.parent)&&node.parent.operatorToken.kind===ts.SyntaxKind.PlusToken))add(queryText(node),'SQL literal',node);
      ts.forEachChild(node,visit);
    }
    visit(tree);
  }else if(EMBEDDED_FILE.test(file)){
    // Lexical host extraction only: comments are skipped; no host code is executed.
    let i=0;while(i<text.length){
      if(text.startsWith('//',i)||text[i]==='#'){const end=text.indexOf('\n',i);i=end<0?text.length:end+1;continue;}
      if(text.startsWith('/*',i)){const end=text.indexOf('*/',i+2);i=end<0?text.length:end+2;continue;}
      const c=text[i];if(!['"',"'",'`'].includes(c)){i++;continue;}
      const start=i, triple=text.slice(i,i+3)===c.repeat(3), delimiter=triple?c.repeat(3):c, verbatim=text[i-1]==='@';i+=delimiter.length;let value='',closed=false;
      while(i<text.length){if(text.startsWith(delimiter,i)){if(verbatim&&text[i+1]===c){value+=c;i+=2;continue;}i+=delimiter.length;closed=true;break;}if(text[i]==='\\'&&!verbatim&&c!=='`'){value+=text[i+1]||'';i+=2;}else value+=text[i++];}
      if(closed&&looksSQL(value)){const location=at(text,start),interpolated=/[f$]@?$/.test(text.slice(Math.max(0,start-2),start));units.push({file,text:value,...location,source:'Inline lexical host string',owner:'SQL literal',dynamic:interpolated||/\$\{|\{\w+\}/.test(value),inLoop:false});}
    }
    gaps.push(`${file}: inline strings use lexical host extraction; variable flow, concatenation and loop ownership are unverified`);
  }
  return {units,gaps};
}

function auditSQL(inputs,policy){
  const objects=[],queries=[],findings=[],gaps=[],signatures=new Map();let sqlFiles=0,hostFiles=0,parsedQueries=0,lexicalQueries=0,unitsRead=0;
  const counts=new Map();
  function add(rule,unit,token,message,remediation,subject=unit.owner||'(query)'){
    const severity=policy.rules[rule];if(!severity||severity==='off')return;
    const location=unit.source==='SQL file'?at(unit.text,token?.start||0):{line:unit.line+(token?unit.text.slice(0,token.start).split('\n').length-1:0),column:unit.column};
    const base=`${rule}:${unit.file}:${subject}`,n=(counts.get(base)||0)+1;counts.set(base,n);
    findings.push({id:`${base}:${n}`,rule,severity,file:unit.file,...location,subject,message,remediation,reviewRequired:true});
  }
  for(const input of inputs){
    const extraction=SQL_FILE.test(input.file)?{units:[{...input,source:'SQL file',line:1,column:1,owner:'SQL script',dynamic:false}],gaps:[]} :extractInline(input.file,input.text);
    if(SQL_FILE.test(input.file))sqlFiles++;else hostFiles++;
    gaps.push(...extraction.gaps);
    for(const unit of extraction.units){
      if(++unitsRead>1000){gaps.push('SQL unit limit reached; remaining queries omitted');break;}
      if(/\{[{%]/.test(unit.text)){gaps.push(`${unit.file}:${unit.line}: SQL template requires configured templater; static SQL checks omitted`);continue;}
      const lex=tokenize(unit.text);gaps.push(...lex.gaps.map(g=>`${unit.file}:${unit.line}: ${g}`));let tokens=lex.tokens;
      // Dollar-quoted routine bodies are code, not SQL string data; scan them once.
      tokens=tokens.flatMap(t=>{if(t.kind!=='body')return [t];const body=tokenize(t.value,t.bodyStart);gaps.push(...body.gaps.map(g=>`${unit.file}:${unit.line}: ${g}`));return body.tokens;});
      if(tokens.length>15000){gaps.push(`${unit.file}:${unit.line}: SQL token budget omitted analysis`);continue;}
      let balance=0;for(const token of tokens){if(token.value==='(')balance++;if(token.value===')')balance--;if(balance<0)break;}if(balance!==0)gaps.push(`${unit.file}:${unit.line}: Unclosed or mismatched SQL parentheses; dialect verification required`);
      const routine= tokens.some((t,i)=>['PROCEDURE','PROC','FUNCTION','TRIGGER'].includes(upper(t))&&tokens.slice(Math.max(0,i-4),i).some(p=>['CREATE','ALTER'].includes(upper(p))));
      for(let i=0;i<tokens.length;i++){
        if(!['CREATE','ALTER'].includes(upper(tokens[i])))continue;
        if(upper(tokens[i])==='ALTER'&&upper(tokens[i-1])==='OR')continue;
        let k=i+1;if(upper(tokens[k])==='OR')k+=2;if(['MATERIALIZED','TEMP','TEMPORARY'].includes(upper(tokens[k])))k++;
        const keyword=upper(tokens[k]),kind={PROC:'procedure',PROCEDURE:'procedure',VIEW:'view',FUNCTION:'function',TABLE:'table',TRIGGER:'trigger'}[keyword];if(!kind)continue;
        let n=k+1;if(upper(tokens[n])==='IF')n+=3;const name=nameAt(tokens,n);if(!name.value)continue;
        const location=unit.source==='SQL file'?at(unit.text,tokens[i].start):{line:unit.line,column:unit.column};
        let end=name.end;while(end<tokens.length&&!['AS','BEGIN','RETURN','LANGUAGE','GO'].includes(upper(tokens[end]))&&tokens[end].value!==';')end++;
        const header=tokens.slice(name.end,end);
        if(kind==='view'&&upper(tokens[end])==='AS'){let projection=end+1;while(projection<tokens.length&&upper(tokens[projection])!=='FROM'&&tokens[projection].value!==';'){header.push(tokens[projection++]);}}
        const contract=hash(header.map(t=>t.contractValue??(t.kind==='word'?t.value.toLowerCase():t.value)).join(' '));
        objects.push({id:`${unit.file}:${kind}:${name.value}`,key:`${kind}:${name.value.toLowerCase()}`,name:name.value,kind,file:unit.file,...location,source:unit.source,confidence:'Lexical declaration',contract});
        if(policy.sql.requireSchemaQualification&&!name.value.includes('.'))add('sql-schema-qualification',unit,tokens[i],'Database object is not schema-qualified','Use the established schema explicitly after checking name resolution and deployment permissions.',name.value);
        let nextDefinition=name.end;while(nextDefinition<tokens.length&&!['GO','CREATE','ALTER'].includes(upper(tokens[nextDefinition])))nextDefinition++;
        if(kind==='procedure'&&policy.sql.requireNoCount&&policy.sql.dialect==='tsql'&&!tokens.slice(name.end,nextDefinition).some((t,j,a)=>upper(t)==='NOCOUNT'&&upper(a[j+1])==='ON'))add('sql-nocount',unit,tokens[i],'Procedure has no SET NOCOUNT ON declaration','For SQL Server, review result-count behavior and add the team-required NOCOUNT declaration.',name.value);
      }
      const statements=routine?[tokens]:splitStatements(tokens);
      for(const statement of statements){
        if(!statement.length)continue;
        const op=upper(statement.find(t=>['SELECT','WITH','INSERT','UPDATE','DELETE','MERGE','EXEC','EXECUTE','CREATE','ALTER'].includes(upper(t))));if(!op)continue;
        let validation='Lexical only';
        if(!routine&&!unit.dynamic&&statement.length<1500&&unit.text.length<32000&&!lex.gaps.length){
          const db={postgres:'Postgresql',mysql:'MySQL',sqlite:'SQLite',tsql:'TransactSQL'}[policy.sql.dialect];
          const candidates=db?[db]:['Postgresql','MySQL','TransactSQL','SQLite'];
          const from=statement[0].start,to=tokens[tokens.indexOf(statement.at(-1))+1]?.start??unit.text.length;
          for(const database of candidates)try{new Parser().astify(unit.text.slice(from,to),{database});validation=`Parsed (${database})`;break;}catch{}
        }
        if(validation.startsWith('Parsed'))parsedQueries++;else lexicalQueries++;
        const refs=[];for(let j=0;j<statement.length-1;j++)if(['FROM','JOIN','UPDATE','INTO','EXEC','EXECUTE'].includes(upper(statement[j]))&&isName(statement[j+1])&&!['SELECT','SET','ONLY'].includes(upper(statement[j+1])))refs.push(nameAt(statement,j+1).value);
        const loc=unit.source==='SQL file'?at(unit.text,statement[0].start):{line:unit.line,column:unit.column};
        const shape=normalized(statement),fingerprint=hash(shape),id=`${unit.file}:${loc.line}:${queries.length}`;
        const query={id,file:unit.file,...loc,source:unit.source,owner:unit.owner,operation:op,dynamic:unit.dynamic,parameterized:statement.some(t=>t.value==='?'||/^\$\d+$|^@[A-Za-z_]\w*$/.test(t.value))&&!unit.dynamic,validation,tables:[...new Set(refs)],fingerprint};queries.push(query);
        if(!['CREATE','ALTER'].includes(op)){if(!signatures.has(fingerprint))signatures.set(fingerprint,[]);signatures.get(fingerprint).push(query);}
        if(unit.dynamic)add('sql-dynamic-query',unit,statement[0],'SQL text contains interpolation or concatenation; parameter binding is unverified','Use driver-bound parameters for values; use an allowlist for identifiers. Review tagged-template libraries before changing behavior.');
        if(unit.inLoop)add('design-query-in-loop',unit,statement[0],'Database call appears inside a loop or collection callback (N+1 candidate)','Review batching or set-based access through the existing data-access abstraction; preserve ordering and transaction semantics.');
        const joins=statement.filter(t=>upper(t)==='JOIN').length;
        if(joins>policy.sql.maxJoins)add('sql-complex-query',unit,statement[0],`Query has ${joins} joins; exceeds team review threshold`,'Review query responsibility, indexing and execution plans. Extract reusable views/queries only when semantics match.');
        for(let j=0;j<statement.length;j++){
          if(upper(statement[j])==='SELECT'){
            let end=j+1;while(end<statement.length&&!['FROM','INTO','SELECT'].includes(upper(statement[end]))&&statement[end].value!==';')end++;
            for(let p=j+1;p<end;p++)if(statement[p].value==='*'&&(p===j+1||['.',','].includes(statement[p-1]?.value)||upper(statement[p-1])==='DISTINCT'||p+1===end||statement[p+1]?.value===',')){add('sql-select-star',unit,statement[p],'Wildcard projection couples consumers to implicit column contracts','Select explicit columns and aliases; preserve output names/order expected by consumers.');break;}
          }
          if(['PASSWORD','SECRET','CONNECTION_STRING'].includes(upper(statement[j]))&&statement.slice(j+1,j+4).some(t=>t.kind==='string'))add('hardcoded-secret',unit,statement[j],'Potential SQL credential literal (value withheld)','Remove credentials from scripts and use the approved secret provisioning mechanism. Rotate the credential if real.','SQL credential');
          if(['EXEC','EXECUTE'].includes(upper(statement[j]))&&(statement[j+1]?.value==='('||/^@/.test(statement[j+1]?.value||'')))add('sql-dynamic-query',unit,statement[j],'Dynamic SQL execution has unverified parameter binding','Review driver/server parameter binding and allowlist dynamic identifiers; validate permissions and plan reuse.');
          if(['UPDATE','DELETE'].includes(upper(statement[j]))){let end=j+1;while(end<statement.length&&statement[end].value!==';'&&upper(statement[end])!=='GO')end++;let depth=0,bounded=false;for(const token of statement.slice(j+1,end)){if(token.value==='(')depth++;if(token.value===')')depth--;if(upper(token)==='WHERE'&&depth===0)bounded=true;}if(!bounded)add('sql-unbounded-write',unit,statement[j],'UPDATE/DELETE has no visible outer WHERE clause','Confirm full-table intent. Add a bounded predicate and database regression tests before changing data behavior.');}
        }
      }
    }
  }
  const reuse=[];
  for(const [fingerprint,matches]of signatures)if(matches.length>=policy.sql.duplicateThreshold){const first=matches[0];reuse.push({id:fingerprint,kind:'Repeated SQL shape',occurrences:matches.map(({file,line,column})=>({file,line,column})),note:'Literal-normalized structural similarity; review semantics before sharing an implementation.'});add('sql-duplicate-query',{...first,text:'',line:first.line,column:first.column},null,`${matches.length} queries share a literal-normalized SQL shape`,'Consider an existing repository method, parameterized query, view or function after verifying permissions, transactions and result contracts.',fingerprint.slice(0,12));}
  if(lexicalQueries)gaps.push(`${lexicalQueries} SQL units have lexical checks only; dialect syntax, routine compilation and behavior require repository SQL tools/database tests`);
  return {objects,queries,reuse,findings,gaps:[...new Set(gaps)],coverage:{sqlFiles,hostFiles,unitsRead:Math.min(unitsRead,1000),parsedQueries,lexicalQueries,complete:!gaps.some(g=>/omitted|limit reached|Unclosed/.test(g))}};
}
module.exports={auditSQL,tokenize,extractInline,SQL_FILE,CODE_FILE,EMBEDDED_FILE,hash};
