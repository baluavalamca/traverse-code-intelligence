const fs = require('node:fs/promises');
const path = require('node:path');
const ts = require('typescript');
const prettier = require('prettier/standalone');
const tsPlugin = require('prettier/plugins/typescript');
const estreePlugin = require('prettier/plugins/estree');
const YAML = require('yaml');
const {minimatch}=require('minimatch');
const { z } = require('zod');
const { safePath } = require('./snapshots.cjs');
const { createHash } = require('node:crypto');
const {auditSQL,SQL_FILE,CODE_FILE,EMBEDDED_FILE}=require('./sql-audit.cjs');
const {auditDesign}=require('./design-audit.cjs');
const {auditQuality,RULES:QUALITY_RULES,PERFORMANCE_DEFAULTS}=require('./quality-audit.cjs');

const RULES = {
  ...QUALITY_RULES,
  'syntax-error': 'error',
  'hardcoded-secret': 'error',
  'hardcoded-endpoint': 'warning',
  'hardcoded-path': 'warning',
  'magic-number': 'warning',
  'duplicate-literal': 'warning',
  'no-var': 'warning',
  'no-debugger': 'error',
  'no-eval': 'error',
  'no-console': 'warning',
  'no-explicit-any': 'warning',
  eqeqeq: 'warning',
  'tsconfig-strict': 'warning',
  'editorconfig-newline': 'warning',
  'editorconfig-whitespace': 'warning',
  'editorconfig-indent': 'warning',
  'prettier-format': 'warning',
  'sql-select-star':'warning',
  'sql-unbounded-write':'error',
  'sql-dynamic-query':'warning',
  'sql-schema-qualification':'warning',
  'sql-nocount':'warning',
  'sql-complex-query':'warning',
  'sql-duplicate-query':'warning',
  'sql-contract-change':'error',
  'design-query-in-loop':'warning',
  'design-large-function':'warning',
  'design-module-coupling':'warning',
  'design-layer-boundary':'error',
  'design-ui-data-access':'warning',
  'design-import-cycle':'warning',
  'design-duplicate-implementation':'warning',
};
const IGNORED = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', 'vendor', '.next', '.venv', 'desktop', 'release']);
const SOURCE = /\.[cm]?[jt]sx?$/i;
const CONFIG = /(?:^|\/)(?:eslint\.config\.|\.eslintrc|prettier\.config\.|\.prettierrc|[^/]+\.config\.)/i;
const POLICY_PATH = '.traverse/standards.json';
const policySchema = z.object({
  version: z.literal(1).optional(),
  $schema: z.string().optional(),
  rules: z.record(z.string(), z.enum(['off', 'warning', 'error'])).optional(),
  ignore: z.array(z.string().min(1).max(256)).max(100).optional(),
  allowedNumbers: z.array(z.number()).max(100).optional(),
  allowedUrlPatterns: z.array(z.string().max(256)).max(100).optional(),
  allowedPathPatterns: z.array(z.string().max(256)).max(100).optional(),
  duplicateThreshold: z.number().int().min(2).max(20).optional(),
  migration: z.object({ failOnNewWarnings: z.boolean().optional(), failOnExistingWarnings: z.boolean().optional() }).strict().optional(),
  sql:z.object({dialect:z.enum(['auto','postgres','mysql','sqlite','tsql']).optional(),requireSchemaQualification:z.boolean().optional(),requireNoCount:z.boolean().optional(),maxJoins:z.number().int().min(1).max(30).optional(),duplicateThreshold:z.number().int().min(2).max(20).optional()}).strict().optional(),
  design:z.object({maxFunctionLines:z.number().int().min(10).max(1000).optional(),maxModuleImports:z.number().int().min(2).max(200).optional(),minDuplicateTokens:z.number().int().min(20).max(500).optional(),duplicateThreshold:z.number().int().min(2).max(20).optional(),forbiddenDependencies:z.array(z.object({from:z.string().min(1).max(256),to:z.string().min(1).max(256)}).strict()).max(40).optional()}).strict().optional(),
  performance:z.object({maxDomContentLoadedMs:z.number().positive().max(60000).optional(),maxTransferKB:z.number().positive().max(100000).optional(),maxRequests:z.number().int().positive().max(10000).optional(),maxStepMs:z.number().positive().max(30000).optional(),maxRegressionPercent:z.number().min(0).max(100).optional(),requireMeasuredComparison:z.boolean().optional()}).strict().optional(),
}).strict();
const FORMAT_KEYS = ['semi', 'singleQuote', 'jsxSingleQuote', 'trailingComma', 'tabWidth', 'useTabs', 'printWidth', 'bracketSpacing', 'bracketSameLine', 'arrowParens', 'endOfLine', 'quoteProps', 'singleAttributePerLine'];

function glob(file, pattern) {
  if(typeof pattern!=='string'||pattern.length>256||file.length>8192||/\{[^}]*\.\./.test(pattern)||(pattern.match(/\{/g)||[]).length>2)return false;
  return minimatch(file,pattern,{dot:true,nocomment:true,nonegate:true});
}
function normalizedSeverity(value) {
  const severity = Array.isArray(value) ? value[0] : value;
  return severity === 0 || severity === 'off' ? 'off' : severity === 1 || severity === 'warn' ? 'warning' : severity === 2 || severity === 'error' ? 'error' : null;
}
function formatOptions(data) {
  const options = {};
  for (const key of FORMAT_KEYS) if (['boolean', 'number', 'string'].includes(typeof data?.[key])) options[key] = data[key];
  return options;
}
async function inventory(root) {
  const files = [], gaps = [];
  let limitReached = false;
  async function walk(dir, depth = 0) {
    if (depth > 16) { gaps.push('Standards traversal depth limit reached'); return; }
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (files.length >= 12000) { limitReached = true; return; }
      if (entry.isSymbolicLink()) { gaps.push('Symbolic link omitted from standards inventory'); continue; }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!IGNORED.has(entry.name)) await walk(full, depth + 1); }
      else if (entry.isFile()) files.push(path.relative(root, full).replaceAll('\\', '/'));
    }
  }
  await walk(root);
  if (limitReached) gaps.push('12,000-file standards inventory limit reached');
  return { files: files.sort(), gaps, complete: !limitReached && !gaps.length };
}
async function readText(root, file, overrides) {
  safePath(file);
  if (Object.prototype.hasOwnProperty.call(overrides, file)) return overrides[file];
  const full = path.resolve(root, file), real = await fs.realpath(full), base = await fs.realpath(root);
  if (!real.startsWith(base + path.sep) || (await fs.lstat(full)).isSymbolicLink()) throw Error('Outside-root or symbolic-link file');
  if ((await fs.stat(full)).size > 512000) throw Error('512 KB file budget exceeded');
  return fs.readFile(full, 'utf8');
}
async function discoverPolicy(root, files, overrides = {}) {
  const policy = { version: 1, rules: { ...RULES }, ignore: [], allowedNumbers: [-1, 0, 1, 2], allowedUrlPatterns: [], allowedPathPatterns: [], duplicateThreshold: 3, migration: { failOnNewWarnings: true, failOnExistingWarnings: false }, sources: [], gaps: [], formatter: null, editorconfig: [], scripts: {}, externalChecks: [] };
  policy.sql={dialect:'auto',requireSchemaQualification:false,requireNoCount:false,maxJoins:5,duplicateThreshold:3};
  policy.design={maxFunctionLines:80,maxModuleImports:20,minDuplicateTokens:50,duplicateThreshold:2,forbiddenDependencies:[]};
  policy.performance={...PERFORMANCE_DEFAULTS};
  async function data(file) {
    const text = await readText(root, file, overrides);
    if (file.endsWith('.yaml') || file.endsWith('.yml')) return YAML.parse(text, { maxAliasCount: 20 });
    const parsed = ts.parseConfigFileTextToJson(file, text);
    if (parsed.error && /(?:^|\/)(?:\.prettierrc|\.eslintrc)$/.test(file)) return YAML.parse(text, { maxAliasCount: 20 });
    if (parsed.error) throw Error('Invalid data configuration');
    return parsed.config;
  }
  if (files.includes('package.json')) try {
    const pkg = await data('package.json'); policy.scripts = pkg.scripts || {};
    if (pkg.eslintConfig) applyESLint(pkg.eslintConfig, 'package.json#eslintConfig');
    if (pkg.prettier && typeof pkg.prettier === 'object') {
      policy.formatter = { file: 'package.json#prettier', options: formatOptions(pkg.prettier), overrides: pkg.prettier.overrides || [] };
      policy.sources.push({file:'package.json#prettier',kind:'Prettier data configuration',status:'Safe data options inherited; repository plugins not loaded on host'});
      if(pkg.prettier.plugins)policy.gaps.push('package.json#prettier: repository plugins require sandbox verification');
    }
  } catch { policy.gaps.push('Unable to read package.json standards configuration'); }
  function applyESLint(config, file) {
    policy.externalChecks.push('lint');
    const mapping = { 'no-var': 'no-var', 'no-debugger': 'no-debugger', 'no-eval': 'no-eval', 'no-console': 'no-console', '@typescript-eslint/no-explicit-any': 'no-explicit-any', 'no-magic-numbers': 'magic-number', eqeqeq: 'eqeqeq' };
    for (const [name, settings] of Object.entries(config.rules || {})) {
      if (mapping[name] && normalizedSeverity(settings)) policy.rules[mapping[name]] = normalizedSeverity(settings);
    }
    policy.sources.push({ file, kind: 'ESLint data rules', status: 'Supported severities inherited; full ESLint execution still required' });
    if (config.extends || config.overrides) policy.gaps.push(`${file}: inherited/override ESLint rules require the repository's actual lint command`);
  }
  for (const file of files.filter(file => /(?:^|\/)(?:eslint\.config\.[cm]?[jt]s|\.eslintrc(?:\.[\w]+)?)$/.test(file))) {
    if (/\.json$|\.ya?ml$/.test(file) || /\/\.eslintrc$|^\.eslintrc$/.test(file)) {
      try {
        if(file.includes('/')){policy.sources.push({file,kind:'Scoped ESLint data configuration',status:'Nested scope requires repository lint verification'});policy.gaps.push(`${file}: nested ESLint rules are not applied globally; run sandboxed repository lint`);}
        else applyESLint(await data(file), file);
      } catch { policy.gaps.push(`Unable to safely parse ESLint data config: ${file}`); }
    } else policy.sources.push({ file, kind: 'Executable ESLint configuration', status: 'Discovered, not executed on host; run sandboxed lint' });
    if (!policy.externalChecks.includes('lint')) policy.externalChecks.push('lint');
  }
  const prettierFiles = files.filter(file => /(?:^|\/)(?:\.prettierrc(?:\.(?:json|ya?ml))?|prettier\.config\.[cm]?[jt]s|\.prettierrc\.[cm]?[jt]s)$/.test(file));
  for (const file of prettierFiles) {
    if (/\.[cm]?[jt]s$/.test(file) && !/\.json$/.test(file)) {
      policy.sources.push({ file, kind: 'Executable Prettier configuration', status: 'Not executed on host; sandbox format check required' });
      policy.externalChecks.push('format');
    } else try {
      const parsed = await data(file); if (!parsed || typeof parsed !== 'object') throw Error('Invalid formatter configuration');
      if (parsed.plugins) policy.gaps.push(`${file}: repository plugins are not loaded on host; sandbox check required`);
      if (!file.includes('/')) policy.formatter = { file, options: formatOptions(parsed), overrides: parsed.overrides || [] };
      else policy.gaps.push(`${file}: nested Prettier configuration requires sandbox verification`);
      policy.sources.push({ file, kind: 'Prettier data configuration', status: 'Built-in trusted parser only; safe options inherited' });
    } catch { policy.gaps.push(`Unable to safely parse formatter configuration: ${file}`); }
  }
  if (files.includes('.editorconfig')) {
    try {
      let section = null;
      for (const raw of (await readText(root, '.editorconfig', overrides)).split(/\r?\n/)) {
        const line = raw.trim(); if (!line || /^[#;]/.test(line)) continue;
        if (line.startsWith('[') && line.endsWith(']')) { section = { pattern: line.slice(1, -1), options: {} }; policy.editorconfig.push(section); if (/\{[^}]*\.\./.test(section.pattern)||(section.pattern.match(/\{/g)||[]).length>2) policy.gaps.push('Complex EditorConfig numeric-range/brace patterns require sandbox formatter verification'); }
        else if (section && line.includes('=')) { const [key, ...value] = line.split('='); section.options[key.trim()] = value.join('=').trim(); }
      }
      policy.sources.push({ file: '.editorconfig', kind: 'EditorConfig', status: 'newline, trailing whitespace, indentation and line ending checks' });
      policy.externalChecks.push('format');
    } catch { policy.gaps.push('Unable to parse .editorconfig'); }
  }
  for(const file of files.filter(f=>f.endsWith('/.editorconfig'))){policy.sources.push({file,kind:'Scoped EditorConfig',status:'Nested configuration requires repository formatter verification'});policy.gaps.push(`${file}: nested EditorConfig requires sandbox verification`);policy.externalChecks.push('format');}
  if (files.includes(POLICY_PATH)) {
    try {
      const custom = policySchema.parse(await data(POLICY_PATH));
      for(const boundary of custom.design?.forbiddenDependencies||[])for(const pattern of [boundary.from,boundary.to])if(/\{[^}]*\.\./.test(pattern)||(pattern.match(/\{/g)||[]).length>2)throw Error('Unsupported architecture boundary glob complexity');
      for (const rule of Object.keys(custom.rules || {})) if (!(rule in RULES)) throw Error('Unknown standards rule: ' + rule);
      Object.assign(policy.rules, custom.rules || {});
      for (const key of ['ignore', 'allowedNumbers', 'allowedUrlPatterns', 'allowedPathPatterns', 'duplicateThreshold']) if (custom[key] !== undefined) policy[key] = custom[key];
      Object.assign(policy.migration, custom.migration || {});
      Object.assign(policy.sql,custom.sql||{});Object.assign(policy.design,custom.design||{});
      Object.assign(policy.performance,custom.performance||{});
      policy.sources.push({ file: POLICY_PATH, kind: 'Traverse team policy', status: 'Validated data policy' });
    } catch (error) { policy.gaps.push(`${POLICY_PATH}: invalid policy; default rules retained (${error.message.slice(0,300)})`); policy.invalid = true; }
  }
  policy.rules['syntax-error'] = 'error';
  if(policy.rules['hardcoded-secret']!=='error')policy.gaps.push('Hardcoded secret checking is mandatory and remains error-level regardless of style-rule configuration');
  policy.rules['hardcoded-secret']='error';
  for(const file of files.filter(f=>/(?:^|\/)(?:\.sqlfluff|\.sqlfluffignore|\.sql-lint\.json|sqlfluff\.cfg)$/.test(f))){policy.sources.push({file,kind:'SQL tool configuration',status:'Discovered; full rules/templating/ignore scope require sandbox SQL lint'});policy.externalChecks.push('sql-lint');if(file==='.sqlfluff'&&policy.sql.dialect==='auto')try{let section='';for(const raw of (await readText(root,file,overrides)).split(/\r?\n/)){const row=raw.trim();if(row.startsWith('['))section=row.toLowerCase();if(section==='[sqlfluff]'){const match=row.match(/^dialect\s*=\s*(postgres|mysql|sqlite|tsql)\s*(?:[#;].*)?$/i);if(match)policy.sql.dialect=match[1].toLowerCase();}}}catch{policy.gaps.push('Unable to read SQL dialect configuration');}}
  for (const script of ['lint', 'format:check', 'typecheck','lint:sql','test:sql','test:architecture']) if (policy.scripts[script]) policy.externalChecks.push({'format:check':'format','lint:sql':'sql-lint','test:sql':'sql-test','test:architecture':'architecture'}[script]||script);
  if (files.some(f => /(?:^|\/)tsconfig(?:\.[\w-]+)?\.json$/.test(f))) policy.externalChecks.push('typecheck');
  if (policy.formatter) policy.externalChecks.push('format');
  if (!policy.sources.length) policy.sources.push({ file: '(built in)', kind: 'Conservative baseline', status: 'No repository-specific standards data found' });
  policy.externalChecks = [...new Set(policy.externalChecks)];
  return policy;
}

function binding(node, tree) {
  const parent = node.parent;
  if ((ts.isVariableDeclaration(parent) || ts.isPropertyDeclaration(parent) || ts.isPropertyAssignment(parent)) && parent.initializer === node) return parent.name.getText(tree).replace(/^['"]|['"]$/g, '');
  if (ts.isJsxAttribute(parent) && parent.initializer === node) return parent.name.getText(tree);
  if (ts.isBinaryExpression(parent) && parent.right === node && parent.operatorToken.kind === ts.SyntaxKind.EqualsToken) return parent.left.getText(tree);
  let current = parent;
  while (current && !ts.isSourceFile(current)) {
    if ((ts.isFunctionDeclaration(current) || ts.isMethodDeclaration(current)) && current.name) return current.name.getText(tree);
    current = current.parent;
  }
  return '(module)';
}
function literalContext(node) {
  const parent = node.parent;
  return ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) && ['require','import'].includes(parent.expression.text)) || ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) && parent.name === node);
}
function credentialName(subject){
  const leaf=subject.match(/(?:^|\.)([\w$]+)$|\[['"]([^'"]+)['"]\]$/);
  const name=leaf?(leaf[1]||leaf[2]):subject;
  return !Object.hasOwn(RULES,name)&&/(?:password|passwd|passcode|secret|token|api[_-]?key|authorization|connectionstring)/i.test(name)&&!/(?:count|length|size|label|name|pattern|prefix|suffix|message|description|enabled|format|type)$/i.test(name);
}
function scanText(file, text, policy) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, /\.[jt]sx$/.test(file) ? ts.ScriptKind.TSX : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS);
  const findings = [], repeated = new Map(), counters = new Map();
  const isTest = /(?:^|\/)(?:__tests__|fixtures|test|tests)(?:\/|$)|\.(?:test|spec)\./i.test(file);
  const add = (rule, node, message, remediation, subject = binding(node, tree)) => {
    const severity = policy.rules[rule]; if (severity === 'off') return;
    const location = tree.getLineAndCharacterOfPosition(node.getStart(tree));
    const base = `${rule}:${file}:${subject}`, occurrence = (counters.get(base) || 0) + 1; counters.set(base, occurrence);
    findings.push({ id: `${base}:${occurrence}`, rule, severity, file, line: location.line + 1, column: location.character + 1, subject, message, remediation, reviewRequired: rule !== 'syntax-error' });
  };
  function visit(node) {
    if (ts.isVariableDeclarationList(node) && !(node.flags & (ts.NodeFlags.Const | ts.NodeFlags.Let))) add('no-var', node, 'var declaration', 'Use const or let after checking scope and reassignment behavior.');
    if (ts.isDebuggerStatement(node)) add('no-debugger', node, 'Debugger statement', 'Remove debugger before migration acceptance.');
    if (node.kind === ts.SyntaxKind.AnyKeyword && !file.endsWith('.d.ts')) add('no-explicit-any', node, 'Explicit any type', 'Use an explicit domain type or unknown with validation.');
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(node.operatorToken.kind)) add('eqeqeq', node, 'Coercive equality comparison', 'Review coercion semantics before using strict equality.');
    if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && ts.isIdentifier(node.expression) && ['eval','Function'].includes(node.expression.text)) add('no-eval', node, 'Dynamic code construction or execution', 'Use a data-driven operation or an approved sandbox; do not evaluate repository text.');
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(tree) === 'console' && !isTest) add('no-console', node, 'Console call in application code', 'Use the repository logging abstraction and redact sensitive values.');
    if (ts.isStringLiteralLike(node) && !literalContext(node)) {
      const value = node.text, subject = binding(node, tree), direct = (ts.isVariableDeclaration(node.parent) || ts.isPropertyAssignment(node.parent) || ts.isPropertyDeclaration(node.parent) || ts.isJsxAttribute(node.parent) || (ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && node.parent.right === node));
      if ((direct && credentialName(subject) && value.trim().length >= 4 && !/^(?:YOUR[_ -]|<|\$\{|Bearer\s*$|REPLACE[_ -])/i.test(value))||/^[a-z][\w+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i.test(value)) add('hardcoded-secret', node, 'Potential credential embedded in a literal (value withheld)', 'Remove the literal, rotate it if real, and use the repository secret/configuration mechanism.', subject);
      const endpoint=/^(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|smtp):\/\//i.test(value)||(/(?:host|server|address|ip|url)/i.test(subject)&&/^(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?$/.test(value));
      if (!CONFIG.test(file) && endpoint && !policy.allowedUrlPatterns.some(p => glob(value, p))) add('hardcoded-endpoint', node, 'Absolute URL, service endpoint or IP embedded in source', 'Use the existing validated environment/configuration or endpoint abstraction. Review public/documentation URLs before changing them.', subject);
      if (!CONFIG.test(file) && /^(?:[a-z]:[\\/]|\/(?:home|Users|var|etc|opt|srv|mnt)\/)/i.test(value) && !policy.allowedPathPatterns.some(p => glob(value, p))) add('hardcoded-path', node, 'Machine-specific absolute path literal', 'Use a caller-supplied path, platform directory API, or repository configuration.', subject);
      if (!isTest && value.length >= 8 && !/^\//.test(value)) { if (!repeated.has(value)) repeated.set(value, []); repeated.get(value).push(node); }
    }
    if (ts.isNumericLiteral(node)) {
      const signed = ts.isPrefixUnaryExpression(node.parent) && node.parent.operator === ts.SyntaxKind.MinusToken ? -Number(node.text) : Number(node.text);
      const valueNode = ts.isPrefixUnaryExpression(node.parent) ? node.parent : node;
      const parent = valueNode.parent, declared = ts.isVariableDeclaration(parent) && parent.initializer === valueNode && /^[A-Z][A-Z\d_]+$/.test(parent.name.getText(tree));
      if(ts.isVariableDeclaration(parent)&&parent.initializer===valueNode&&credentialName(parent.name.getText(tree)))add('hardcoded-secret',node,'Potential numeric credential embedded in source (value withheld)','Use the approved secret/configuration mechanism and rotate the value if real.',parent.name.getText(tree));
      if (!isTest && !policy.allowedNumbers.includes(signed) && !declared && !ts.isEnumMember(parent) && !ts.isLiteralTypeNode(parent)) add('magic-number', node, 'Unexplained numeric literal', 'Use an existing domain constant or validated configuration where the number represents shared business/configuration meaning.');
    }
    if(ts.isTemplateExpression(node)&&!CONFIG.test(file)&&/^https?:\/\/[^/$]+/i.test(node.head.text)&&!policy.allowedUrlPatterns.some(p=>glob(node.head.text,p)))add('hardcoded-endpoint',node,'Template expression contains a fixed deployment origin','Use the existing endpoint configuration while preserving the dynamic URL components.');
    ts.forEachChild(node, visit);
  }
  visit(tree);
  for (const nodes of repeated.values()) if (nodes.length >= policy.duplicateThreshold) add('duplicate-literal', nodes[0], `Literal is repeated ${nodes.length} times in this file (value withheld)`, 'Consider a named constant only if these occurrences share the same meaning.');
  for (const diagnostic of tree.parseDiagnostics) {
    const position = diagnostic.start || 0, location = tree.getLineAndCharacterOfPosition(position);
    findings.push({ id: `syntax-error:${file}:${location.line + 1}`, rule: 'syntax-error', severity: 'error', file, line: location.line + 1, column: location.character + 1, subject: '(syntax)', message: 'Source could not be parsed completely', remediation: 'Correct syntax before treating this scan as complete.', reviewRequired: false });
  }
  return findings;
}

function editorSettings(file, policy) {
  let result = {};
  for (const section of policy.editorconfig) {
    const patterns = [section.pattern, '**/' + section.pattern];
    if (patterns.some(p => glob(file, p))) result = { ...result, ...section.options };
  }
  return result;
}
function formattingFor(file, policy) {
  if (!policy.formatter) return null;
  const editor=editorSettings(file,policy),base={};if(editor.indent_style)base.useTabs=editor.indent_style==='tab';if(/^\d+$/.test(editor.indent_size||''))base.tabWidth=Number(editor.indent_size);if(/^\d+$/.test(editor.max_line_length||''))base.printWidth=Number(editor.max_line_length);if(['lf','crlf','cr'].includes(editor.end_of_line))base.endOfLine=editor.end_of_line;
  let result = { ...base, ...policy.formatter.options };
  for (const override of policy.formatter.overrides || []) {
    const patterns = Array.isArray(override.files) ? override.files : [override.files];
    if (patterns.some(pattern => typeof pattern === 'string' && glob(file, pattern))) result = { ...result, ...formatOptions(override.options) };
  }
  return { ...result, parser: 'typescript', plugins: [tsPlugin, estreePlugin] };
}
async function formatEdits(changes, policy) {
  const result = [];
  for (const change of changes) {
    let content = change.content;
    const options = SOURCE.test(change.file) ? formattingFor(change.file, policy) : null;
    if (options) content = await prettier.format(content, options);
    result.push({ ...change, content });
  }
  return result;
}

async function scanRepository(root, options = {}) {
  const overrides = options.overrides || {}, found = await inventory(root);
  const files = [...new Set([...found.files, ...Object.keys(overrides)])].sort();
  const policy = options.policy ? {...options.policy,performance:{...PERFORMANCE_DEFAULTS,...options.policy.performance},rules:{...RULES,...options.policy.rules},sql:{dialect:'auto',requireSchemaQualification:false,requireNoCount:false,maxJoins:5,duplicateThreshold:3,...options.policy.sql},design:{maxFunctionLines:80,maxModuleImports:20,minDuplicateTokens:50,duplicateThreshold:2,forbiddenDependencies:[],...options.policy.design}} : await discoverPolicy(root, files, overrides);
  const gaps = [...found.gaps, ...policy.gaps], findings = [], source = files.filter(f => SOURCE.test(f)||SQL_FILE.test(f)||EMBEDDED_FILE.test(f)),inputs=[];
  const included = source.filter(f => !policy.ignore.some(pattern => glob(f, pattern)));
  let bytes = 0, scanned = 0;
  const digest = createHash('sha256').update(JSON.stringify(policy));
  for (const file of included) {
    if (scanned >= 2000) { gaps.push(`${included.length - scanned} files omitted by 2,000-source-file scan limit`); break; }
    try {
      const text = await readText(root, file, overrides), size = Buffer.byteLength(text);
      if (size > 512000 || bytes + size > 20000000) { gaps.push(`Read budget omitted ${file}`); continue; }
      bytes += size; scanned++; digest.update(JSON.stringify([file,text])); inputs.push({file,text});if(SOURCE.test(file))findings.push(...scanText(file, text, policy));
      const settings = editorSettings(file, policy), lines = text.split('\n');
      const addFormat = (rule, message, line) => { if (policy.rules[rule] !== 'off') findings.push({ id: `${rule}:${file}`, rule, severity: policy.rules[rule], file, line, column: 1, subject: '(format)', message, remediation: 'Apply the inherited EditorConfig/formatter rules to this file.', reviewRequired: true }); };
      if (settings.insert_final_newline === 'true' && !text.endsWith('\n')) addFormat('editorconfig-newline', 'Final newline required by EditorConfig', lines.length);
      if (settings.trim_trailing_whitespace === 'true' && lines.some(line => /[\t ]+\r?$/.test(line))) addFormat('editorconfig-whitespace', 'Trailing whitespace conflicts with EditorConfig', lines.findIndex(line => /[\t ]+\r?$/.test(line)) + 1);
      if ((settings.indent_style === 'space' && lines.some(line => /^\t/.test(line))) || (settings.indent_style === 'tab' && lines.some(line => /^ {2,}\S/.test(line)))) addFormat('editorconfig-indent', 'Indentation conflicts with EditorConfig', 1);
      if (settings.end_of_line === 'lf' && /\r\n/.test(text)) addFormat('editorconfig-newline', 'CRLF conflicts with required LF line endings', 1);
      const format = SOURCE.test(file)?formattingFor(file, policy):null;
      if (format && policy.rules['prettier-format'] !== 'off') try {
        if ((await prettier.format(text, format)) !== text) findings.push({ id: `prettier-format:${file}`, rule: 'prettier-format', severity: policy.rules['prettier-format'], file, line: 1, column: 1, subject: '(format)', message: 'File differs from inherited Prettier data options', remediation: 'Format changed files using the inherited safe formatter; verify repository plugins in the sandbox.', reviewRequired: true });
      } catch { gaps.push(`Formatter could not parse ${file}`); }
    } catch (error) { gaps.push(`Standards read omitted ${file}: ${error.message}`); }
  }
  const sql=auditSQL(inputs,policy),design=auditDesign(inputs,policy),quality=auditQuality(inputs,policy);
  findings.push(...sql.findings,...design.findings,...quality.findings);gaps.push(...sql.gaps,...design.gaps);
  const extraChecks=[...(sql.coverage.sqlFiles||sql.queries.length||sql.gaps.some(g=>g.includes('unresolved database-call'))?['sql-lint','sql-test']:[]),...(policy.design.forbiddenDependencies.length?['architecture']:[]),...(quality.coverage.jsTsFiles?['security','performance']:[])];
  for (const file of files.filter(f => /(?:^|\/)tsconfig(?:\.[\w-]+)?\.json$/.test(f))) try {
    const configText=await readText(root,file,overrides);digest.update(JSON.stringify([file,configText]));
    const parsed = ts.parseConfigFileTextToJson(file, configText);
    if (parsed.error) { gaps.push(`Invalid TypeScript config: ${file}`); continue; }
    const opts = parsed.config.compilerOptions || {};
    if ((opts.strict === false || opts.noImplicitAny === false) && policy.rules['tsconfig-strict'] !== 'off') findings.push({ id: `tsconfig-strict:${file}`, rule: 'tsconfig-strict', severity: policy.rules['tsconfig-strict'], file, line: 1, column: 1, subject: 'compilerOptions', message: 'TypeScript strictness is explicitly disabled', remediation: 'Review strict-mode adoption with the repository owner; run actual type checking.', reviewRequired: true });
    if (parsed.config.extends) gaps.push(`${file}: inherited TypeScript settings need the actual typecheck command`);
  } catch { gaps.push(`Unable to read TypeScript config ${file}`); }
  for(const file of [...new Set(['package.json',...policy.sources.map(s=>s.file.split('#')[0])])].filter(f=>files.includes(f)&&!SOURCE.test(f))){try{digest.update(JSON.stringify([file,await readText(root,file,overrides)]));}catch{gaps.push(`Unable to read standards fingerprint file ${file}`);}}
  const unsupported = files.filter(f=>/\.(?:py|java|cs|go|rs|vue|svelte)$/i.test(f));
  if(unsupported.length) gaps.push(`${unsupported.length} non-JS/TS host files have inline-SQL string extraction only, not host-language standards/design analysis; use their configured tools.`);
  const readGaps = gaps.filter(g => /omitted|limit reached|Unable to read|invalid policy|Invalid TypeScript|could not parse/i.test(g));
  const errors = findings.filter(f => f.severity === 'error').length, warnings = findings.filter(f => f.severity === 'warning').length;
  return { time: new Date().toISOString(), fingerprint:digest.digest('hex'), scope:'JS/TS standards, security and performance candidates; SQL/design review', policy,quality:{...quality,findings:undefined}, sql:{...sql,findings:undefined},design:{...design,findings:undefined},findings, summary: { errors, warnings, hardcoded: findings.filter(f => f.rule.startsWith('hardcoded-') || f.rule === 'magic-number' || f.rule === 'duplicate-literal').length }, coverage: { candidateFiles: source.length, excludedByPolicy: source.length - included.length, scannedFiles: scanned, omittedFiles: included.length - scanned, unsupportedSourceFiles:unsupported.length, bytesRead: bytes, complete: found.complete && scanned === included.length && sql.coverage.complete && !policy.invalid && !readGaps.length }, gaps: [...new Set(gaps)], externalChecks: [...new Set([...policy.externalChecks,...extraChecks])].map(type => ({ type, status: 'Untested', note: 'Run actual repository tools in the isolated verification environment; repository scripts/config modules are never executed on host. Database semantics require an approved disposable test database.' })) };
}
function compareScans(baseline, target, changedFiles) {
  const old = new Set(baseline.findings.map(f => f.id));
  const contracts=(baseline.sql?.objects||[]).filter(o=>!target.sql?.objects.some(t=>t.key===o.key&&t.contract===o.contract));
  const severity=baseline.policy.rules['sql-contract-change'];
  const contractFindings=severity&&severity!=='off'?contracts.map(o=>({id:`sql-contract-change:${o.file}:${o.key}`,rule:'sql-contract-change',severity,file:o.file,line:o.line,column:o.column,subject:o.name,message:'Database object was removed or its declaration contract changed',remediation:'Preserve the established object/parameter/result contract or create a separately reviewed compatibility baseline with database regression evidence.',reviewRequired:true})):[];
  const added = [...target.findings.filter(f => !old.has(f.id)),...contractFindings];
  const resolved = baseline.findings.filter(f => !target.findings.some(t => t.id === f.id));
  const newWarnings = added.filter(f => f.severity === 'warning');
  const reasons = [];
  if (!baseline.coverage.complete || !target.coverage.complete) reasons.push('Standards coverage is incomplete; review the explicit gaps before applying.');
  if (target.summary.errors) reasons.push(`${target.summary.errors} target standards errors must be resolved.`);
  if(contractFindings.some(f=>f.severity==='error'))reasons.push('Database object contract changes require a separately reviewed compatibility baseline.');
  if (baseline.policy.migration.failOnNewWarnings && newWarnings.length) reasons.push(`${newWarnings.length} new standards warnings were introduced.`);
  if (baseline.policy.migration.failOnExistingWarnings && target.summary.warnings) reasons.push('Team policy requires a warning-free target.');
  return { allowed: !reasons.length, status: reasons.length ? 'Blocked' : target.summary.warnings ? 'Pass with baseline warning debt' : 'Pass', reasons, added, resolved, changedFiles, baseline: baseline.summary, target:{...target.summary,errors:target.summary.errors+contractFindings.filter(f=>f.severity==='error').length,warnings:target.summary.warnings+contractFindings.filter(f=>f.severity==='warning').length}, requiredExternalChecks:[...new Set([...baseline.externalChecks,...target.externalChecks].map(c=>c.type))], policySources: baseline.policy.sources };
}
function reportMarkdown(audit, repoName = 'Repository') {
  const sqlText=audit.sql?`\n\n## SQL object catalog\n${audit.sql.objects.map(o=>`- ${o.kind}: ${o.name} — ${o.file}:${o.line} (${o.confidence})`).join('\n')||'No supported declarations found.'}\n\n## Query inventory\n${audit.sql.queries.map(q=>`- ${q.operation} — ${q.file}:${q.line}; ${q.source}; ${q.validation}; dynamic=${q.dynamic}; parameterMarker=${q.parameterized}; referenced names: ${q.tables.join(', ')||'unresolved'}`).join('\n')||'No supported query strings found.'}\n\n## SQL coverage\n${JSON.stringify(audit.sql.coverage)}\n\n## Design and reusability\n${audit.design?.note||''}\n${(audit.design?.observations||[]).map(o=>`- ${o.kind} — ${o.file}:${o.line}: ${o.note}`).join('\n')}\n${[...audit.sql.reuse,...(audit.design?.reuse||[])].map(g=>`- ${g.kind}: ${g.note}\n${g.occurrences.map(o=>`  - ${o.file}:${o.line}`).join('\n')}`).join('\n')}`:'';
  return `# Coding standards: ${repoName}\n\nGenerated: ${audit.time}\nCoverage: ${audit.coverage.scannedFiles}/${audit.coverage.candidateFiles} source files; ${audit.coverage.excludedByPolicy} policy exclusions; complete=${audit.coverage.complete}.\nErrors: ${audit.summary.errors}; warnings: ${audit.summary.warnings}; hardcoded candidates: ${audit.summary.hardcoded}.\n\n## Inherited configuration\n${audit.policy.sources.map(s => `- ${s.file}: ${s.kind} — ${s.status}`).join('\n')}\n\n## Findings\n${audit.findings.map(f => `- [${f.severity}] ${f.rule} — ${f.file}:${f.line}:${f.column}\n  ${f.message}\n  Remediation: ${f.remediation}`).join('\n') || 'No supported static findings.'}\n\n## External verification\n${audit.externalChecks.map(c => `- ${c.type}: ${c.status} — ${c.note}`).join('\n')}\n\n## Gaps\n${audit.gaps.map(g => '- ' + g).join('\n')}\n\nStatic candidates are reviewable policy findings, not proof that every literal is wrong or every secret is real. Literal values are withheld from findings. No repository scripts/config modules were executed on host.\n`+sqlText+(audit.quality?'\n\n## Security and performance assurance\n'+JSON.stringify(audit.quality,null,2):'');
}
module.exports = { scanRepository, discoverPolicy, scanText, compareScans, formatEdits, reportMarkdown, POLICY_PATH, glob, RULES };
