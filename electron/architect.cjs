const { z } = require("zod");
const { randomUUID, createHash } = require("node:crypto");
const CRITERIA = [
  "continuity",
  "delivery",
  "maintainability",
  "dataSafety",
  "operability",
  "portability",
  "security",
  "performance",
];
const STRATEGIES = [
  {
    id: "harden",
    name: "Retain and harden",
    pattern: "Current topology with explicit module and data boundaries",
    ratings: [5, 5, 2, 5, 3, 3, 3, 2],
    tradeoff:
      "Lowest initial change surface, with limited architectural renewal. Validate support lifecycle and accumulated debt.",
  },
  {
    id: "modernize",
    name: "Incremental modernization",
    pattern: "Modular application with contract-preserving adapters",
    ratings: [4, 4, 4, 4, 4, 3, 4, 4],
    tradeoff:
      "Stages framework and code improvements while preserving contracts. Existing coupling can constrain sequencing.",
  },
  {
    id: "strangler",
    name: "Strangler migration",
    pattern: "Compatibility edge with incrementally replaced capabilities",
    ratings: [5, 2, 4, 3, 3, 4, 4, 3],
    tradeoff:
      "Supports staged cutover but introduces coexistence, routing, observability and data consistency work.",
  },
  {
    id: "replatform",
    name: "Replatform / replacement",
    pattern:
      "Parallel target application with explicit contract and data cutover",
    ratings: [2, 1, 5, 2, 4, 5, 3, 4],
    tradeoff:
      "Offers broad structural change with the largest parity, data migration and delivery uncertainty.",
  },
];
const ratings = z
  .object(
    Object.fromEntries(
      CRITERIA.map((k) => [
        k,
        ["security", "performance"].includes(k)
          ? z.number().min(1).max(5).default(3)
          : z.number().min(1).max(5),
      ]),
    ),
  )
  .strict();
const requestSchema = z
  .object({
    goal: z.string().min(10).max(2500),
    targetPlatform: z.string().max(300).default("Undecided"),
    availability: z.string().max(200).default("Unknown"),
    scale: z.string().max(300).default("Unknown"),
    recovery: z.string().max(300).default("Unknown"),
    dataConstraints: z.string().max(500).default("Unknown"),
    teamConstraints: z.string().max(500).default("Unknown"),
    deadlineBudget: z.string().max(300).default("Unknown"),
    securityRequirements: z.string().max(500).default("Unknown"),
    performanceTargets: z.string().max(500).default("Unknown"),
    weights: z
      .object(
        Object.fromEntries(
          CRITERIA.map((k) => [
            k,
            ["security", "performance"].includes(k)
              ? z.number().min(0).max(5).default(0)
              : z.number().min(0).max(5),
          ]),
        ),
      )
      .strict()
      .optional(),
    ratings: z.record(z.enum(STRATEGIES.map((s) => s.id)), ratings).optional(),
  })
  .strict();
function recommend(repo, input, retrieval = { results: [] }) {
  const requirements = requestSchema.parse(input),
    weights = requirements.weights || {
      continuity: 5,
      delivery: 3,
      maintainability: 4,
      dataSafety: 5,
      operability: 4,
      portability: 2,
      security: 5,
      performance: 4,
    },
    sum = Object.values(weights).reduce((a, b) => a + b, 0);
  if (!sum) throw Error("At least one decision weight must be nonzero");
  const alternatives = STRATEGIES.map((s) => {
    const scores =
      requirements.ratings?.[s.id] ||
      Object.fromEntries(CRITERIA.map((key, i) => [key, s.ratings[i]]));
    return {
      ...s,
      ratings: scores,
      score: Number(
        (
          (CRITERIA.reduce((n, key) => n + weights[key] * scores[key], 0) /
            sum /
            5) *
          100
        ).toFixed(1),
      ),
      ratingOrigin: requirements.ratings?.[s.id]
        ? "Owner-supplied ratings"
        : "Explicit default assumptions; review before acceptance",
    };
  }).sort((a, b) => b.score - a.score);
  const gaps = [
    "Scores compare the stated weights and ratings; they are not measured performance, cost estimates or proof of a globally best architecture.",
  ];
  for (const key of [
    "availability",
    "scale",
    "recovery",
    "dataConstraints",
    "teamConstraints",
    "deadlineBudget",
    "securityRequirements",
    "performanceTargets",
  ])
    if (!requirements[key] || /^unknown|undecided$/i.test(requirements[key]))
      gaps.push("Unconfirmed requirement: " + key);
  if (!retrieval.results.length)
    gaps.push(
      "No matching indexed external/repository evidence was retrieved; collect sources and rebuild the knowledge index.",
    );
  if (!repo.standards?.coverage.complete)
    gaps.push("Repository standards coverage is missing or incomplete.");
  const winner = alternatives[0],
    ties = alternatives
      .filter((a) => winner.score - a.score <= 0.1)
      .map((a) => a.name);
  const components = [
    {
      id: "edge",
      name: "Contract / compatibility edge",
      responsibility:
        "Preserve exposed API, UI and data contracts during staged cutover.",
    },
    {
      id: "application",
      name: "Application capability modules",
      responsibility:
        "Separate business capabilities according to verified ownership and dependency boundaries.",
    },
    {
      id: "adapters",
      name: "Persistence and integration adapters",
      responsibility:
        "Keep driver binding, SQL contracts and external interfaces behind established abstractions.",
    },
    {
      id: "verification",
      name: "Verification and observability",
      responsibility:
        "Compare baseline/target behavior and retain rollback and operational evidence.",
    },
  ];
  const phases = [
    {
      name: "Baseline and decision",
      deliverables: [
        "Pin source and database contracts",
        "Confirm NFRs, owners and constraints",
        "Review alternatives and ADR",
      ],
      gate: "Owner reviews assumptions and architecture decision",
    },
    {
      name: "Compatibility and pilot",
      deliverables: [
        "Choose one bounded capability",
        "Preserve interfaces and schema contracts",
        "Create reviewed code/SQL proposals",
      ],
      gate: "Standards, architecture boundaries and contract checks pass",
    },
    {
      name: "Parity and cutover rehearsal",
      deliverables: [
        "Run baseline/target tests",
        "Exercise data migration in disposable environment",
        "Measure operational and performance conditions",
      ],
      gate: "No unexplained parity differences; rollback rehearsal evidence",
    },
    {
      name: "Staged adoption",
      deliverables: [
        "Review deployment routing and monitoring",
        "Approve release-specific rollback plan",
        "Retire old capability only after acceptance",
      ],
      gate: "Separate release approval; no production deployment performed by this document",
    },
  ];
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        commit: repo.commit,
        standards: repo.standards?.fingerprint,
        requirements,
        weights,
      }),
    )
    .digest("hex");
  const assessment = {
    dependencies: repo.dependencies.slice(0, 20).map((d) => ({
      name: d.name,
      version: d.resolvedVersion || d.version,
      file: d.file,
      line: d.line,
    })),
    capabilityCandidates: (repo.features || []).slice(0, 12).map((f) => ({
      name: f.name,
      files: f.paths.length,
      source: f.paths[0] || null,
    })),
    sqlKinds: Object.fromEntries(
      ["procedure", "view", "function", "table", "trigger"].map((kind) => [
        kind,
        (repo.standards?.sql?.objects || []).filter((o) => o.kind === kind)
          .length,
      ]),
    ),
    hotspots: (repo.standards?.findings || [])
      .filter((f) => f.severity === "error" || f.rule.startsWith("design-"))
      .slice(0, 12)
      .map((f) => ({
        rule: f.rule,
        file: f.file,
        line: f.line,
        severity: f.severity,
      })),
    notes: [],
  };
  if ((repo.standards?.sql?.objects.length || 0) > 0)
    assessment.notes.push(
      "Database declarations are present. Preserve parameter/result contracts and validate data/permission parity in a disposable database.",
    );
  if (assessment.hotspots.some((f) => f.rule === "design-import-cycle"))
    assessment.notes.push(
      "Import cycles require boundary repair before capability extraction; a service split is not automatically justified.",
    );
  if (assessment.hotspots.some((f) => f.severity === "error"))
    assessment.notes.push(
      "Baseline standards errors are visible blockers for applying migration proposals.",
    );
  assessment.notes.push(
    "Capability names come from source folders and remain domain-model candidates until confirmed by an owner.",
  );
  phases[1].deliverables.unshift(
    {
      harden:
        "Prioritize supported-runtime and standards debt without changing topology",
      modernize:
        "Select one inventoried capability and modernize behind its existing interface",
      strangler:
        "Define the compatibility route and single data owner before extracting a capability",
      replatform:
        "Build parallel baseline/target contract fixtures before implementing the replacement",
    }[winner.id],
  );
  return {
    id: randomUUID(),
    repoId: repo.id,
    commit: repo.commit,
    standardsFingerprint: repo.standards?.fingerprint || null,
    fingerprint,
    time: new Date().toISOString(),
    status: "Draft — provisional recommendation",
    requirements,
    weights,
    alternatives,
    recommended: winner.id,
    ties,
    components,
    phases,
    gaps,
    evidence: retrieval.results.map((r) => ({
      id: r.id,
      title: r.title,
      file: r.file,
      line: r.line,
      url: r.url,
      trust: r.trust,
      capturedAt: r.capturedAt,
    })),
    baseline: {
      dependencies: repo.dependencies.length,
      standardsErrors: repo.standards?.summary.errors ?? null,
      standardsWarnings: repo.standards?.summary.warnings ?? null,
      sqlObjects: repo.standards?.sql?.objects.length || 0,
    },
    qualityAssurance: repo.standards?.quality || null,
    review: null,
    assessment,
  };
}
function markdown(plan, repoName = "Repository") {
  const selected = plan.alternatives.find((a) => a.id === plan.recommended);
  return `# Migration architecture decision: ${repoName}\n\nSnapshot: ${plan.commit}\nStatus: ${plan.status}\nGenerated: ${plan.time}\n\n## Repository assessment\n${JSON.stringify(plan.assessment, null, 2)}\n\n## Requirements\n${Object.entries(
    plan.requirements,
  )
    .filter(([k]) => !["ratings", "weights"].includes(k))
    .map(([k, v]) => `- ${k}: ${v}`)
    .join(
      "\n",
    )}\n\n## Proposed decision\n${selected.name}: ${selected.pattern}.\n${selected.tradeoff}\n\n## Alternative comparison\n${plan.alternatives.map((a) => `- ${a.name}: ${a.score}/100. ${a.ratingOrigin}. ${a.tradeoff}\n  Ratings: ${JSON.stringify(a.ratings)}`).join("\n")}\nWeights: ${JSON.stringify(plan.weights)}\n\n## Security and performance assurance\n${JSON.stringify(plan.qualityAssurance, null, 2)}\nSecurity and performance ratings remain review assumptions. Require threat-boundary, authorization and baseline/target performance evidence before release.\n\n## Target responsibilities\n${plan.components.map((c) => `- ${c.name}: ${c.responsibility}`).join("\n")}\n\n## Migration phases and gates\n${plan.phases.map((p) => `### ${p.name}\n${p.deliverables.map((d) => "- " + d).join("\n")}\nGate: ${p.gate}`).join("\n\n")}\n\n## Evidence\n${plan.evidence.map((e) => `- [${e.id}] ${e.title} — ${e.url || `${e.file || "Inventory"}:${e.line || 1}`} (${e.trust})`).join("\n") || "No matching indexed evidence."}\n\n## Open decisions and limits\n${plan.gaps.map((g) => "- " + g).join("\n")}\n\n## Review\n${plan.review ? `${plan.review.owner} at ${plan.review.time}: ${plan.review.note}` : "Not reviewed"}\n\nArchitecture acceptance does not prove code/data parity or authorize deployment. Cost, capacity, engine compatibility and recovery objectives need measured evidence.\n`;
}
module.exports = { recommend, markdown, CRITERIA, STRATEGIES, requestSchema };
