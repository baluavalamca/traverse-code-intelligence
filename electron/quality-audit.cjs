const ts = require("typescript");
const CODE = /\.[cm]?[jt]sx?$/i;
const RULES = {
  "security-electron-isolation": "error",
  "security-tls-verification": "error",
  "security-shell-command": "warning",
  "security-html-sink": "warning",
  "security-sensitive-log": "warning",
  "security-dynamic-url": "warning",
  "security-cors-credentials": "warning",
  "performance-sync-io": "warning",
  "performance-network-in-loop": "warning",
  "performance-unbounded-concurrency": "warning",
};
const PERFORMANCE_DEFAULTS = {
  maxDomContentLoadedMs: 3000,
  maxTransferKB: 2048,
  maxRequests: 100,
  maxStepMs: 1500,
  maxRegressionPercent: 10,
  requireMeasuredComparison: false,
};
function auditQuality(inputs, policy) {
  const findings = [],
    counts = new Map();
  let files = 0;
  for (const { file, text } of inputs.filter((i) => CODE.test(i.file))) {
    files++;
    const tree = ts.createSourceFile(
        file,
        text,
        ts.ScriptTarget.Latest,
        true,
        /\.[jt]sx$/i.test(file)
          ? ts.ScriptKind.TSX
          : /\.[cm]?js$/i.test(file)
            ? ts.ScriptKind.JS
            : ts.ScriptKind.TS,
      ),
      aliases = new Map();
    let usesElectron = false;
    const testOrTool =
      /(?:^|\/)(?:tests?|__tests__|fixtures|scripts|tools)(?:\/|$)|\.(?:test|spec|config)\./i.test(
        file,
      );
    function add(rule, node, message, remediation) {
      const severity = policy.rules[rule];
      if (!severity || severity === "off") return;
      const line =
          tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
        base = `${rule}:${file}`,
        n = (counts.get(base) || 0) + 1;
      counts.set(base, n);
      findings.push({
        id: base + ":" + n,
        rule,
        severity,
        file,
        line,
        column: 1,
        subject: rule.startsWith("security-")
          ? "security review"
          : "performance review",
        message,
        remediation,
        reviewRequired: true,
        confidence:
          rule === "security-electron-isolation" ||
          rule === "security-tls-verification"
            ? "explicit configuration"
            : "review candidate",
      });
    }
    function collect(node) {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier)
      ) {
        const mod = node.moduleSpecifier.text.replace(/^node:/, "");
        if (["fs", "fs/promises", "child_process"].includes(mod)) {
          if (node.importClause?.name)
            aliases.set(node.importClause.name.text, mod);
          const bindings = node.importClause?.namedBindings;
          if (bindings && ts.isNamespaceImport(bindings))
            aliases.set(bindings.name.text, mod);
          if (bindings && ts.isNamedImports(bindings))
            for (const e of bindings.elements)
              aliases.set(
                e.name.text,
                mod + ":" + (e.propertyName?.text || e.name.text),
              );
        }
      }
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        ts.isCallExpression(node.initializer) &&
        node.initializer.expression.getText(tree) === "require" &&
        ts.isStringLiteral(node.initializer.arguments[0] || {})
      )
        aliases.set(
          node.name.text,
          node.initializer.arguments[0].text.replace(/^node:/, ""),
        );
      ts.forEachChild(node, collect);
    }
    collect(tree);
    function electronImport(node) {
      if (
        ts.isImportDeclaration(node) &&
        ts.isStringLiteral(node.moduleSpecifier) &&
        node.moduleSpecifier.text === "electron"
      )
        usesElectron = true;
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(tree) === "require" &&
        ts.isStringLiteral(node.arguments[0] || {}) &&
        node.arguments[0].text === "electron"
      )
        usesElectron = true;
      ts.forEachChild(node, electronImport);
    }
    electronImport(tree);
    const literal = (node) =>
      node &&
      (ts.isStringLiteralLike(node) ||
        ts.isNumericLiteral(node) ||
        node.kind === ts.SyntaxKind.TrueKeyword ||
        node.kind === ts.SyntaxKind.FalseKeyword);
    const safeHTML = (node) =>
      literal(node) ||
      (ts.isCallExpression(node) &&
        /^(?:DOMPurify\.sanitize|sanitizeHtml)$/.test(
          node.expression.getText(tree),
        ));
    const loop = (node) => {
      let p = node.parent;
      while (p) {
        if (
          ts.isForStatement(p) ||
          ts.isForOfStatement(p) ||
          ts.isForInStatement(p) ||
          ts.isWhileStatement(p) ||
          ts.isDoStatement(p)
        )
          return true;
        if (
          ts.isCallExpression(p) &&
          ts.isPropertyAccessExpression(p.expression) &&
          ["map", "forEach", "flatMap"].includes(p.expression.name.text)
        )
          return true;
        p = p.parent;
      }
      return false;
    };
    function visit(node) {
      if (ts.isPropertyAssignment(node)) {
        const key = node.name.getText(tree).replace(/^['"]|['"]$/g, ""),
          value = node.initializer;
        const electronPreference =
          usesElectron ||
          (ts.isPropertyAssignment(node.parent.parent) &&
            node.parent.parent.name.getText(tree) === "webPreferences");
        if (
          electronPreference &&
          ((["nodeIntegration", "allowRunningInsecureContent"].includes(key) &&
            value.kind === ts.SyntaxKind.TrueKeyword) ||
            (["contextIsolation", "sandbox", "webSecurity"].includes(key) &&
              value.kind === ts.SyntaxKind.FalseKeyword))
        )
          add(
            "security-electron-isolation",
            node,
            "Security-sensitive Electron option is explicitly permissive",
            "Review the BrowserWindow/session context; retain sandbox, context isolation and web security. Expose narrow sender-checked IPC.",
          );
        if (
          key === "rejectUnauthorized" &&
          value.kind === ts.SyntaxKind.FalseKeyword
        )
          add(
            "security-tls-verification",
            node,
            "TLS certificate verification is explicitly disabled",
            "Keep established TLS verification enabled and fix trust/certificate configuration.",
          );
        if (
          key === "credentials" &&
          value.kind === ts.SyntaxKind.TrueKeyword &&
          ts.isObjectLiteralExpression(node.parent) &&
          node.parent.properties.some(
            (p) =>
              ts.isPropertyAssignment(p) &&
              p.name.getText(tree) === "origin" &&
              ts.isStringLiteral(p.initializer) &&
              p.initializer.text === "*",
          )
        )
          add(
            "security-cors-credentials",
            node,
            "Credentialed CORS configuration includes a wildcard origin",
            "Use an explicit trusted-origin policy and validate actual response behavior. This candidate is not a confirmed exploitable misconfiguration.",
          );
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ) {
        const name = node.left.getText(tree);
        if (
          name === "process.env.NODE_TLS_REJECT_UNAUTHORIZED" &&
          ts.isStringLiteralLike(node.right) &&
          node.right.text === "0"
        )
          add(
            "security-tls-verification",
            node,
            "Process-wide TLS verification is disabled",
            "Remove the override and configure the trusted certificate authority.",
          );
        if (
          ts.isPropertyAccessExpression(node.left) &&
          ["innerHTML", "outerHTML"].includes(node.left.name.text) &&
          !safeHTML(node.right)
        )
          add(
            "security-html-sink",
            node,
            "Variable content is assigned to a raw HTML sink",
            "Prefer textContent/structured DOM or an established context-appropriate sanitizer. Review source-to-sink data flow.",
          );
      }
      if (
        ts.isJsxAttribute(node) &&
        node.name.getText(tree) === "dangerouslySetInnerHTML"
      )
        add(
          "security-html-sink",
          node,
          "React raw-HTML rendering needs source/sanitizer review",
          "Confirm content trust and context-appropriate sanitization; avoid raw HTML for plain text.",
        );
      if (ts.isCallExpression(node)) {
        const expression = node.expression.getText(tree),
          receiver = ts.isPropertyAccessExpression(node.expression)
            ? node.expression.expression.getText(tree)
            : expression,
          method = ts.isPropertyAccessExpression(node.expression)
            ? node.expression.name.text
            : expression,
          origin = aliases.get(receiver) || aliases.get(expression) || "";
        if (
          (origin === "child_process" &&
            ["exec", "execSync"].includes(method)) ||
          /^child_process:exec(?:Sync)?$/.test(origin)
        )
          add(
            "security-shell-command",
            node,
            "Shell-capable process API requires argument and execution-boundary review",
            "Use an allowlisted executable and structured arguments where appropriate. Never interpolate repository/request content into shell commands.",
          );
        if (
          !testOrTool &&
          ((origin === "fs" && /Sync$/.test(method)) ||
            (origin === "child_process" && /Sync$/.test(method)) ||
            /^(?:fs|child_process):\w+Sync$/.test(origin))
        )
          add(
            "performance-sync-io",
            node,
            "Synchronous filesystem/process call can block a shared event loop",
            "Measure the call path, then use async I/O or an isolated worker where responsiveness matters. CLI/bootstrap usage can be intentional.",
          );
        if (
          /^console\./.test(expression) &&
          node.arguments.some((a) =>
            /(?:password|authorization|apiKey|accessToken|refreshToken)/i.test(
              a.getText(tree),
            ),
          )
        )
          add(
            "security-sensitive-log",
            node,
            "Logging expression references a credential-shaped field (value withheld)",
            "Use the repository logger and structured redaction; verify logs do not contain credentials or personal data.",
          );
        const network =
          expression === "fetch" ||
          /^(?:axios|http|https|client)\.(?:get|post|request)$/.test(
            expression,
          );
        if (
          network &&
          node.arguments[0] &&
          /^(?:req|request)\.(?:query|body|params|headers)(?:\.|\[)/.test(
            node.arguments[0].getText(tree),
          )
        )
          add(
            "security-dynamic-url",
            node,
            "Network target references request-controlled data",
            "Review SSRF boundaries: approved origins, address validation and redirect policy. Static syntax does not establish exploitability.",
          );
        if (network && loop(node) && !testOrTool)
          add(
            "performance-network-in-loop",
            node,
            "Network call appears in a loop/collection callback",
            "Measure request fan-out, latency and quotas. Use bounded concurrency/batching or caching where behavior permits.",
          );
        if (
          expression === "Promise.all" &&
          node.arguments.some(
            (a) =>
              ts.isCallExpression(a) &&
              ts.isPropertyAccessExpression(a.expression) &&
              a.expression.name.text === "map",
          ) &&
          !testOrTool
        )
          add(
            "performance-unbounded-concurrency",
            node,
            "Promise.all maps a collection without a visible local concurrency bound",
            "Review collection size and upstream limits. Introduce bounded concurrency only after confirming ordering, error and rate-limit semantics.",
          );
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  const security = findings.filter((f) => f.rule.startsWith("security-")),
    performance = findings.filter((f) => f.rule.startsWith("performance-"));
  return {
    findings,
    security: {
      findings: security.length,
      errors: security.filter((f) => f.severity === "error").length,
      coverage:
        "Bounded JS/TS syntax/configuration candidates; no exploit or full taint analysis",
      assurance: [
        {
          area: "Authentication and authorization",
          status: "Unassessed",
          action:
            "Verify identity/session handling, least privilege and per-object authorization with owner-approved tests.",
        },
        {
          area: "Data and migration boundaries",
          status: "Needs verification",
          action:
            "Verify permissions, residency, backup/restore, rollback, logs and data parity in approved environments.",
        },
        {
          area: "Dependencies and supply chain",
          status: "Unassessed",
          action:
            "Run the repository dependency/security tools against the exact lockfile and record advisory freshness.",
        },
        {
          area: "MCP, RAG and external content",
          status: "Needs verification",
          action:
            "Review allowed servers/tools, source-sharing approvals, provenance, prompt injection and retention.",
        },
      ],
    },
    performance: {
      hotspots: performance.length,
      coverage:
        "Static hotspot candidates; no speedup or load capacity inferred",
      requiredEvidence: [
        "Baseline and target workload/data conditions",
        "Comparable browser/API/database measurements",
        "Tail latency, throughput, resource use and capacity under representative load",
        "Regression budgets, observability and rollback evidence",
      ],
    },
    coverage: { jsTsFiles: files, staticOnly: true },
  };
}
module.exports = { auditQuality, RULES, PERFORMANCE_DEFAULTS };
