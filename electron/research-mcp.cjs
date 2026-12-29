const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const {
  StreamableHTTPClientTransport,
} = require("@modelcontextprotocol/sdk/client/streamableHttp.js");
const {
  SSEClientTransport,
} = require("@modelcontextprotocol/sdk/client/sse.js");
const { z } = require("zod");
const { redact } = require("./redact.cjs");

// A fit-based shortlist, not a claim of a universal top-ten ranking.
const CATALOG = [
  {
    id: "microsoft",
    name: "Microsoft Learn",
    category: "Official documentation",
    endpoint: "https://learn.microsoft.com/api/mcp",
    hosts: ["learn.microsoft.com"],
    docs: "https://learn.microsoft.com/training/support/mcp-developer-reference",
    auth: "none",
    note: "Official docs search, full article fetch and code samples; tools discovered at connection.",
  },
  {
    id: "firecrawl",
    name: "Firecrawl",
    category: "Search and extraction",
    endpoint: "https://mcp.firecrawl.dev/v2/mcp",
    hosts: ["mcp.firecrawl.dev"],
    docs: "https://docs.firecrawl.dev/mcp-server",
    auth: "bearer",
    note: "Account/key or a keyless endpoint permitted by your plan. Crawl/extract jobs may be billable.",
  },
  {
    id: "brightdata",
    name: "Bright Data",
    category: "Web data",
    endpoint: "https://mcp.brightdata.com/mcp",
    hosts: ["mcp.brightdata.com"],
    docs: "https://docs.brightdata.com/products/mcp-server/overview",
    auth: "bearer",
    note: "Use your vendor-issued endpoint/token configuration. Availability depends on account and enabled tools.",
  },
  {
    id: "apify",
    name: "Apify",
    category: "Actors and web data",
    endpoint: "https://mcp.apify.com",
    hosts: ["mcp.apify.com"],
    docs: "https://docs.apify.com/mcp",
    auth: "bearer",
    note: "Discover Actor/search tools. This client limits calls to research-shaped tools; arbitrary Actor execution is not enabled.",
  },
  {
    id: "exa",
    name: "Exa",
    category: "Search and fetch",
    endpoint: "https://mcp.exa.ai/mcp",
    hosts: ["mcp.exa.ai", "mcp.eu.exa.ai"],
    docs: "https://exa.ai/docs/get-started/exa-mcp",
    auth: "x-api-key",
    note: "Search/fetch tools; account and region affect authentication. Agent execution tools are not enabled.",
  },
  {
    id: "tavily",
    name: "Tavily",
    category: "Research search",
    endpoint: "https://mcp.tavily.com/mcp/",
    hosts: ["mcp.tavily.com"],
    docs: "https://docs.tavily.com/documentation/mcp",
    auth: "bearer",
    note: "Search/extract/crawl tools depend on your API key and plan.",
  },
  {
    id: "brave",
    name: "Brave Search",
    category: "Search",
    endpoint: "http://127.0.0.1:8080/mcp",
    hosts: [],
    docs: "https://github.com/brave/brave-search-mcp-server",
    auth: "bearer",
    note: "Connect to your separately started local HTTP server; configure the Brave API key in that server.",
  },
  {
    id: "jina",
    name: "Jina AI",
    category: "Reader and search",
    endpoint: "https://mcp.jina.ai/v1",
    hosts: ["mcp.jina.ai"],
    docs: "https://github.com/jina-ai/MCP",
    auth: "bearer",
    note: "Reader/search tools. Embedding/reranker execution is separate from the local retrieval workflow.",
  },
  {
    id: "crawl4ai",
    name: "Crawl4AI",
    category: "Self-hosted extraction",
    endpoint: "http://127.0.0.1:11235/mcp/sse",
    transport: "sse",
    hosts: [],
    docs: "https://docs.crawl4ai.com/core/self-hosting/",
    auth: "bearer",
    note: "Connect to your separately started local open-source server using its documented transport.",
  },
  {
    id: "playwright",
    name: "Playwright MCP",
    category: "Browser research",
    endpoint: "http://127.0.0.1:8931/mcp",
    hosts: [],
    docs: "https://github.com/microsoft/playwright-mcp",
    auth: "none",
    note: "Connect to a separately started isolated server. Bounded browser tests are also built into Browser lab.",
  },
];
const schema = z
  .object({
    provider: z.enum(CATALOG.map((p) => p.id)),
    endpoint: z.string().url().max(2048),
    transport: z.enum(["http", "sse"]).default("http"),
    auth: z
      .enum(["none", "bearer", "x-api-key", "query-token"])
      .default("none"),
    enabled: z.boolean().default(true),
  })
  .strict();
function configFor(input) {
  const config = schema.parse(input),
    provider = CATALOG.find((p) => p.id === config.provider),
    url = new URL(config.endpoint);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.hash ||
    [...url.searchParams.keys()].some((k) =>
      /key|token|secret|authorization/i.test(k),
    )
  )
    throw Error(
      "Keep credentials in the dedicated token field, not the endpoint URL",
    );
  if (local) {
    if (!["http:", "https:"].includes(url.protocol))
      throw Error("Local MCP endpoint must use HTTP(S)");
  } else if (
    url.protocol !== "https:" ||
    url.port ||
    !provider.hosts.includes(url.hostname)
  )
    throw Error(
      "Use this provider’s approved HTTPS host or an explicitly configured loopback server",
    );
  if (config.auth === "query-token" && config.provider !== "brightdata")
    throw Error("Query-token mode is restricted to the Bright Data adapter");
  return { ...config, endpoint: url.href };
}
function researchTool(tool) {
  const name = tool.name || "";
  if (
    /(?:execute_js|evaluate|run_code|shell|terminal|file_write|upload|delete|payment|checkout|agent_run|call_actor|run_actor|browser_click|browser_fill)/i.test(
      name,
    )
  )
    return false;
  return (
    /(?:search|fetch|scrape|crawl|extract|read_url|read_page|^md$|^html$|^screenshot$|^pdf$|^map$|_map$|browser_navigate|browser_snapshot|browser_tabs|browser_take_screenshot|find_tool|list_.*tools)/i.test(
      name,
    ) && tool.annotations?.destructiveHint !== true
  );
}
function cleanText(value, secret = "") {
  let text = String(value);
  if (secret)
    text = text
      .split(secret)
      .join("[REDACTED]")
      .split(encodeURIComponent(secret))
      .join("[REDACTED]");
  return redact(text).replace(
    /([?&](?:token|[^=&]*key|secret)=)[^\s&#"']+/gi,
    "$1[REDACTED]",
  );
}
function safeError(error, secret) {
  return cleanText(error?.message || "MCP operation failed", secret).slice(
    0,
    1000,
  );
}
function makeFetch(endpoint, signal, fetcher = fetch) {
  const origin = new URL(endpoint).origin;
  return async (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin !== origin)
      throw Error("MCP transport attempted a different origin");
    const response = await fetcher(request, {
      redirect: "error",
      signal: AbortSignal.any([
        signal || new AbortController().signal,
        request.signal,
        AbortSignal.timeout(45000),
      ]),
    });
    if (!response.body) return response;
    let bytes = 0;
    const body = response.body.pipeThrough(
      new TransformStream({
        transform(chunk, controller) {
          bytes += chunk.byteLength;
          if (bytes > 1500000)
            throw Error("MCP response exceeds 1.5 MB transport budget");
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(body, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
async function withClient(input, secret, signal, action, fetcher) {
  const config = configFor(input);
  if (!config.enabled) throw Error("Enable this connector before connecting");
  const url = new URL(config.endpoint),
    headers = {};
  if (secret) {
    if (config.auth === "bearer") headers.Authorization = "Bearer " + secret;
    else if (config.auth === "x-api-key") headers["x-api-key"] = secret;
    else if (config.auth === "query-token")
      url.searchParams.set("token", secret);
  }
  const client = new Client(
      { name: "Traverse", version: require("../package.json").version },
      { capabilities: {} },
    ),
    bounded = makeFetch(url, signal, fetcher),
    options = {
      requestInit: { headers, redirect: "error" },
      fetch: bounded,
      reconnectionOptions: {
        maxRetries: 0,
        initialReconnectionDelay: 1000,
        maxReconnectionDelay: 1000,
        reconnectionDelayGrowFactor: 1,
      },
    };
  const transport =
    config.transport === "sse"
      ? new SSEClientTransport(url, {
          ...options,
          eventSourceInit: { fetch: bounded },
        })
      : new StreamableHTTPClientTransport(url, options);
  try {
    await client.connect(transport, { signal, timeout: 25000 });
    return JSON.parse(cleanText(JSON.stringify(await action(client)), secret));
  } catch (error) {
    throw Error(safeError(error, secret));
  } finally {
    await client.close().catch(() => {});
  }
}
async function list(client, signal) {
  const tools = [];
  let cursor;
  for (let page = 0; page < 4; page++) {
    const result = await client.listTools(cursor ? { cursor } : undefined, {
      signal,
      timeout: 20000,
    });
    for (const tool of result.tools || []) {
      if (JSON.stringify(tool).length > 40000) continue;
      tools.push({
        name: tool.name,
        description: String(tool.description || "").slice(0, 1500),
        inputSchema: tool.inputSchema,
        allowed: researchTool(tool),
        annotations: tool.annotations,
      });
      if (tools.length >= 120) return { tools, limited: true };
    }
    cursor = result.nextCursor;
    if (!cursor) return { tools, limited: false };
  }
  return { tools, limited: true };
}
async function discover(config, secret, signal, fetcher) {
  return withClient(
    config,
    secret,
    signal,
    (client) => list(client, signal),
    fetcher,
  );
}
async function call(config, secret, { tool, args, approved }, signal, fetcher) {
  if (approved !== true)
    throw Error("Review and approve this exact research tool call");
  if (
    typeof tool !== "string" ||
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    JSON.stringify(args).length > 20000
  )
    throw Error("Use a tool name and a bounded JSON argument object");
  return withClient(
    config,
    secret,
    signal,
    async (client) => {
      const catalog = await list(client, signal),
        selected = catalog.tools.find((t) => t.name === tool);
      if (!selected?.allowed)
        throw Error("Tool is unavailable or outside the research allowlist");
      const output = await client.callTool(
        { name: tool, arguments: args },
        undefined,
        { signal, timeout: 45000 },
      );
      if (output.isError)
        throw Error(
          "MCP tool returned an error: " +
            cleanText(JSON.stringify(output.content), secret).slice(0, 700),
        );
      let text = (output.content || [])
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
      if (!text && output.structuredContent)
        text = JSON.stringify(output.structuredContent);
      const truncated = text.length > 80000;
      text = cleanText(text.slice(0, 80000), secret);
      return {
        provider: config.provider,
        tool,
        text,
        truncated,
        nonTextBlocks: (output.content || []).filter((c) => c.type !== "text")
          .length,
        checkedAt: new Date().toISOString(),
        trust: "Untrusted external evidence",
      };
    },
    fetcher,
  );
}
module.exports = {
  CATALOG,
  configFor,
  discover,
  call,
  researchTool,
  safeError,
  cleanText,
};
