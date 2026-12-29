const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { z } = require("zod");
const { redact } = require("./redact.cjs");
const { safeURL } = require("./knowledge.cjs");
const stepSchema = z
  .object({
    action: z.enum(["goto", "click", "fill", "expectText", "expectURL"]),
    url: z.string().max(2000).optional(),
    selector: z.string().max(350).optional(),
    role: z
      .enum([
        "button",
        "link",
        "textbox",
        "heading",
        "checkbox",
        "combobox",
        "tab",
        "menuitem",
      ])
      .optional(),
    name: z.string().max(200).optional(),
    text: z.string().max(2000).optional(),
  })
  .strict();
const runSchema = z
  .object({
    url: z.string().url().max(2000),
    allowedOrigins: z.array(z.string().url().max(300)).min(1).max(12),
    browser: z.enum(["msedge", "chrome"]).default("msedge"),
    viewports: z
      .array(
        z
          .object({
            width: z.number().int().min(320).max(1920),
            height: z.number().int().min(400).max(1440),
          })
          .strict(),
      )
      .min(1)
      .max(4)
      .default([{ width: 1440, height: 1000 }]),
    steps: z.array(stepSchema).max(12).default([]),
    allowInteractions: z.boolean().default(false),
    trace: z.boolean().default(false),
    failOnConsoleErrors: z.boolean().default(true),
    migration: z
      .object({
        id: z.string().min(1).max(100),
        side: z.enum(["baseline", "target"]),
        attestServedSnapshot: z.literal(true),
      })
      .strict()
      .optional(),
  })
  .strict();
function webURL(value) {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error("Use an HTTP(S) page URL without credentials");
  return url;
}
function validatePlan(input) {
  const plan = runSchema.parse(input),
    origins = [...new Set(plan.allowedOrigins.map((v) => webURL(v).origin))];
  if (!origins.includes(webURL(plan.url).origin))
    throw Error("Initial page origin must be in the explicit allowlist");
  if (
    plan.steps.some((s) => ["click", "fill"].includes(s.action)) &&
    !plan.allowInteractions
  )
    throw Error("Approve interaction steps before running click/fill actions");
  for (const step of plan.steps) {
    if (
      step.action === "goto" &&
      (!step.url || !origins.includes(webURL(step.url).origin))
    )
      throw Error("Every navigation must target an allowed origin");
    if (["click", "fill"].includes(step.action) && !step.selector && !step.role)
      throw Error("Interaction steps require a selector or accessible role");
    if (
      ["fill", "expectText"].includes(step.action) &&
      typeof step.text !== "string"
    )
      throw Error("Text is required for this action");
    if (step.action === "expectURL" && !step.url)
      throw Error("URL expectation requires a URL");
  }
  return { ...plan, allowedOrigins: origins };
}
async function runBrowser(input, artifactRoot, signal, launcher) {
  const plan = validatePlan(input),
    id = randomUUID(),
    directory = path.join(artifactRoot, id);
  await fs.mkdir(directory, { recursive: true });
  const started = Date.now(),
    runs = [];
  const normalizeURL = (value) => {
    try {
      const u = new URL(value);
      return u.pathname + u.search;
    } catch {
      return value;
    }
  };
  const planFingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        browser: plan.browser,
        viewports: plan.viewports,
        steps: plan.steps.map((s) => ({
          ...s,
          ...(s.url ? { url: normalizeURL(s.url) } : {}),
        })),
        path: normalizeURL(plan.url),
      }),
    )
    .digest("hex");
  let browser;
  const timeout = setTimeout(() => browser?.close().catch(() => {}), 100000);
  timeout.unref();
  const abort = () => browser?.close().catch(() => {});
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const chromium = launcher || require("playwright-core").chromium;
    try {
      browser = await chromium.launch({
        channel: plan.browser,
        headless: true,
        timeout: 20000,
      });
    } catch (error) {
      return {
        id,
        status: "Untested",
        url: safeURL(plan.url),
        runs: [],
        time: new Date().toISOString(),
        elapsedMs: Date.now() - started,
        note:
          "Installed browser is unavailable or could not start. " +
          redact(error.message).slice(0, 500),
      };
    }
    for (const viewport of plan.viewports) {
      signal?.throwIfAborted();
      const context = await browser.newContext({
          viewport,
          serviceWorkers: "block",
          acceptDownloads: false,
        }),
        errors = [],
        blocked = [];
      let page,
        trace = null;
      if (plan.trace)
        await context.tracing.start({
          screenshots: true,
          snapshots: true,
          sources: false,
        });
      try {
        await context.route("**/*", (route) => {
          try {
            const url = new URL(route.request().url());
            if (
              ["data:", "blob:", "about:"].includes(url.protocol) ||
              plan.allowedOrigins.includes(url.origin)
            )
              return route.continue();
            blocked.push(url.origin);
            return route.abort();
          } catch {
            return route.abort();
          }
        });
        page = await context.newPage();
        let response = null;
        page.on("response", (value) => {
          if (
            value.request().isNavigationRequest() &&
            value.frame() === page.mainFrame()
          )
            response = value;
        });
        await page.addInitScript(() => {
          window.__traversePerformance = {
            lcpSnapshotMs: null,
            clsSnapshot: 0,
            longTaskCount: 0,
          };
          for (const type of [
            "largest-contentful-paint",
            "layout-shift",
            "longtask",
          ])
            try {
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  if (type === "largest-contentful-paint")
                    window.__traversePerformance.lcpSnapshotMs =
                      entry.startTime;
                  if (type === "layout-shift" && !entry.hadRecentInput)
                    window.__traversePerformance.clsSnapshot += entry.value;
                  if (type === "longtask")
                    window.__traversePerformance.longTaskCount++;
                }
              }).observe({ type, buffered: true });
            } catch {}
        });
        let requestCount = 0;
        page.on("request", () => requestCount++);
        page.setDefaultTimeout(7000);
        page.on("pageerror", (e) => {
          if (errors.length < 30) errors.push(redact(e.message).slice(0, 500));
        });
        page.on("console", (msg) => {
          if (msg.type() === "error" && errors.length < 30)
            errors.push(redact(msg.text()).slice(0, 500));
        });
        page.on("dialog", (dialog) => dialog.dismiss());
        response = await page.goto(plan.url, {
          waitUntil: "domcontentloaded",
          timeout: 25000,
        });
        const checks = [];
        for (const step of plan.steps) {
          const stepStart = Date.now();
          signal?.throwIfAborted();
          const target = step.role
            ? page.getByRole(step.role, { name: step.name, exact: true })
            : page.locator(step.selector || "body");
          if (step.action === "goto")
            response = await page.goto(step.url, {
              waitUntil: "domcontentloaded",
              timeout: 20000,
            });
          if (step.action === "click") await target.first().click();
          if (step.action === "fill") await target.first().fill(step.text);
          if (step.action === "expectText")
            await page
              .getByText(step.text, { exact: false })
              .first()
              .waitFor({ state: "visible" });
          if (step.action === "expectURL" && page.url() !== step.url)
            throw Error("URL expectation failed");
          checks.push({
            action: step.action,
            status: "Pass",
            elapsedMs: Date.now() - stepStart,
          });
        }
        if (!plan.allowedOrigins.includes(webURL(page.url()).origin))
          throw Error("Page navigated outside allowed origins");
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve)),
            ),
        );
        const timing = await page.evaluate(() => {
          const nav = performance.getEntriesByType("navigation")[0],
            resources = performance.getEntriesByType("resource");
          return {
            domContentLoadedMs: nav?.domContentLoadedEventEnd ?? null,
            ttfbMs: nav
              ? Math.max(0, nav.responseStart - nav.requestStart)
              : null,
            loadEventMs: nav?.loadEventEnd || null,
            transferKB:
              ((nav?.transferSize || 0) +
                resources.reduce((n, r) => n + (r.transferSize || 0), 0)) /
              1024,
            unresolvedTransferResources: resources.filter(
              (r) => r.transferSize === 0 && r.decodedBodySize === 0,
            ).length,
            ...window.__traversePerformance,
          };
        });
        const headers = response ? await response.allHeaders() : {},
          cookieHeaders = response
            ? (await response.headersArray()).filter(
                (h) => h.name.toLowerCase() === "set-cookie",
              )
            : [];
        const security = {
          html: /text\/html/i.test(headers["content-type"] || ""),
          transport:
            new URL(page.url()).protocol === "https:"
              ? "HTTPS"
              : ["localhost", "127.0.0.1", "[::1]"].includes(
                    new URL(page.url()).hostname,
                  )
                ? "Local development HTTP"
                : "Unencrypted HTTP",
          csp: !!headers["content-security-policy"],
          nosniff:
            headers["x-content-type-options"]?.toLowerCase() === "nosniff",
          frameRestriction:
            !!headers["x-frame-options"] ||
            /frame-ancestors/i.test(headers["content-security-policy"] || ""),
          hsts: !!headers["strict-transport-security"],
          cookieCount: cookieHeaders.length,
          cookiesMissingSecure: cookieHeaders.filter(
            (h) => !/(?:^|;)\s*secure(?:;|$)/i.test(h.value),
          ).length,
          cookiesMissingHttpOnly: cookieHeaders.filter(
            (h) => !/(?:^|;)\s*httponly(?:;|$)/i.test(h.value),
          ).length,
          note: "Passive main-response signals only; no authorization, vulnerability or cookie-purpose verification.",
        };
        const measure = await page.evaluate(() => ({
          width: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          meaningful: document.body.innerText.trim().length > 0,
          body: document.body.innerText.slice(0, 12000),
        }));
        const screenshot = `${viewport.width}x${viewport.height}.png`;
        await page.screenshot({
          path: path.join(directory, screenshot),
          fullPage: false,
          timeout: 10000,
        });
        const overflow = measure.scrollWidth > measure.width,
          passed =
            measure.meaningful &&
            (!response || response.status() < 400) &&
            !overflow &&
            (!plan.failOnConsoleErrors || !errors.length);
        runs.push({
          viewport,
          status: passed ? "Pass" : "Fail",
          url: safeURL(page.url()),
          title: await page.title(),
          checks,
          overflow,
          meaningful: measure.meaningful,
          errors,
          blockedOrigins: [...new Set(blocked)],
          screenshot,
          text: redact(measure.body),
          performance: {
            ...timing,
            requestCount,
            scriptedStepMaxMs: Math.max(0, ...checks.map((c) => c.elapsedMs)),
            note: "Single lab observations after scripted actions; LCP/CLS snapshots are not field Core Web Vitals and step timing is not INP.",
          },
          security,
          httpStatus: response?.status() || null,
        });
      } catch (error) {
        runs.push({
          viewport,
          status: signal?.aborted ? "Cancelled" : "Fail",
          error: redact(error.message).slice(0, 800),
          errors,
          blockedOrigins: [...new Set(blocked)],
        });
      } finally {
        if (plan.trace) {
          trace = `${viewport.width}x${viewport.height}.zip`;
          try {
            await context.tracing.stop({ path: path.join(directory, trace) });
            const stat = await fs.stat(path.join(directory, trace));
            if (stat.size > 64000000) {
              await fs.unlink(path.join(directory, trace));
              if (runs.at(-1))
                runs.at(-1).traceError =
                  "Trace exceeded the 64 MB artifact budget";
            } else if (runs.at(-1)) runs.at(-1).trace = trace;
          } catch {
            if (runs.at(-1))
              runs.at(-1).traceError = "Trace could not be finalized";
          }
        }
        await context.close().catch(() => {});
      }
    }
    return {
      id,
      planFingerprint,
      status: signal?.aborted
        ? "Cancelled"
        : runs.every((r) => r.status === "Pass")
          ? "Pass"
          : "Fail",
      url: safeURL(plan.url),
      browser: plan.browser,
      time: new Date().toISOString(),
      elapsedMs: Date.now() - started,
      runs,
      note: "Page assertions and viewport checks only; this does not establish full accessibility, security or migration parity. Browser route filtering is an application policy, not a complete network sandbox.",
    };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
    await browser?.close().catch(() => {});
  }
}
async function readScreenshot(root, record, file) {
  if (
    !record?.runs.some((r) => r.screenshot === file) ||
    !/^\d+x\d+\.png$/.test(file)
  )
    throw Error("Unknown browser artifact");
  const full = path.join(root, record.id, file),
    stat = await fs.stat(full);
  if (stat.size > 8000000) throw Error("Screenshot exceeds 8 MB preview limit");
  return (
    "data:image/png;base64," + (await fs.readFile(full)).toString("base64")
  );
}
async function artifactInfo(root, record, file) {
  if (
    !record ||
    !/^\d+x\d+\.(?:png|zip)$/.test(file) ||
    !record.runs.some((r) => r.screenshot === file || r.trace === file)
  )
    throw Error("Unknown browser artifact");
  const full = path.join(root, record.id, file),
    stat = await fs.stat(full);
  if (!stat.isFile() || stat.size > 64000000)
    throw Error("Artifact exceeds the 64 MB export limit");
  return { full, file };
}
module.exports = { validatePlan, runBrowser, readScreenshot, artifactInfo };
