import { interpretCapabilities, matchCapabilities } from "./capabilities.mjs";
import { decide } from "./decisions.mjs";
import { claimState } from "./claims.mjs";
import { agentInstructions } from "./agent-instructions.mjs";

export const solutionUpdated = "2026-11-28";
export const solutionLimits =
  "Matches use saved public evidence. Review dates are checked when you search. Capability statements retain their source scope. Saved timings describe small historical batches, and prices describe published terms. Confirm your workload and account limits before use.";
const vocabulary = {
  sandboxes: [
    "sandbox",
    "sandboxes",
    "python",
    "execute code",
    "run code",
    "code execution",
    "coding environment",
  ],
  browser: [
    "browser",
    "browsers",
    "playwright",
    "puppeteer",
    "chromium",
    "screenshots",
    "browse websites",
  ],
  inbox: ["inbox", "email", "mailbox", "receive mail"],
  memory: ["memory", "remember", "conversations", "customer context"],
  "agent-file-storage": ["file storage", "filesystem", "filesystems", "shared drive", "workspace volume", "workspace volumes"],
  "web-data": ["crawl", "crawler", "scrape", "search the web"],
  "tools-mcp": [
    "connect apps",
    "app integrations",
    "tool authentication",
    "oauth",
  ],
  "observability-evals": [
    "trace requests",
    "evaluate responses",
    "observability",
    "evals",
  ],
  "durable-workflows": ["retry jobs", "resume jobs", "durable workflow"],
  "llm-gateways": ["route models", "model gateway", "llm gateway"],
  "voice-agents": ["voice", "speech", "phone calls"],
  "real-time-messaging": [
    "realtime",
    "real-time messaging",
    "progress updates",
  ],
  a2a_hosting_payments: [
    "host an agent",
    "agent hosting",
    "payments",
    "pay for api",
  ],
  "agent-ops": ["coordinate agent teams", "agent approvals"],
};
const words = (value) =>
  String(value)
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];
const matches = (text, phrase) =>
  new RegExp(
    `\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
    "i",
  ).test(text);
const state = (provider, field, now) =>
  claimState(provider.claims[field], { ...provider.contexts?.[field], now });

export function interpretRequest(query, filters = {}, providerWords = []) {
  const text = query
    .toLowerCase()
    .replace(/\b(?:don't|do not|no|not) (?:need|require) (?:a )?gpu\b/g, "");
  const categoryText = text.replace(/\b(?:preserve memory|memory survives pause)\b/g, "");
  const categories = Object.entries(vocabulary)
    .filter(([, terms]) => terms.some((term) => matches(categoryText, term)))
    .map(([id]) => id);
  const requirements = {
    category:
      filters.category || (categories.length === 1 ? categories[0] : "any"),
    card:
      filters.card ||
      (/\b(no[ -]card|without (?:a |an? )?(?:credit )?card|no credit card)\b/.test(
        text,
      )
        ? "no"
        : "any"),
    access:
      filters.access ||
      (/\b(free|no cost|zero cost)\b/.test(text) ? "ongoing" : "any"),
    measured:
      filters.measured ||
      (/\b(benchmarked|measured|timing evidence)\b/.test(text) ? "yes" : "any"),
    task: /\bpython\b/.test(text)
      ? "short-python-sandbox"
      : /\bplaywright\b/.test(text)
        ? "managed-playwright"
        : categories.length === 1 && categories[0] === "memory"
          ? "persistent-agent-memory"
          : categories.length === 1 && categories[0] === "inbox"
            ? "agent-email-inbox"
            : null,
    gpu:
      filters.gpu ||
      (/\b(?:need|require|with|on|using) (?:a )?gpu\b|\bgpu (?:sandbox|compute|workload)/.test(
        text,
      )
        ? "yes"
        : "any"),
  };
  const capabilityRequest = interpretCapabilities(text, requirements.category);
  requirements.capabilities = capabilityRequest.requirements;
  const unresolved = [...capabilityRequest.unresolved];
  if (requirements.category === "browser" && /\b(blocked|blocks|bot detection|captcha|stealth)\b/.test(text)) {
    unresolved.push("Site access and block rates are unmeasured. Saved feature claims cannot confirm that a provider gets past a particular site’s blocks; inspect the browser-blocks guide and plan scope.");
  }
  if (requirements.category === "memory" && /\b(shared|share|multi.agent|multiple agents|team)\b/.test(text)) {
    unresolved.push("Shared-memory permissions, write conflicts and recall quality are unmeasured. Inspect the shared-agent-memory guide for dated scope and plan claims; no provider is confirmed for this requirement.");
  }
  if (requirements.category === "sandboxes" && /\b(keys?|secrets?|credentials?|brokering)\b/.test(text)) {
    unresolved.push("Sandbox credential secrecy and network enforcement are untested. Inspect the sandbox-secrets guide for dated mechanisms and plan claims; no provider is confirmed for this requirement.");
  }
  if (requirements.category === "inbox" && /\b(own|deliverability|inboxes|inbox)\b/.test(text)) {
    unresolved.push("Mailbox provisioning, delivery and plan entitlement need verification. Inspect the agent-email-inboxes guide for dated mailbox, routing and setup claims; deliverability is unmeasured.");
  }
  if (/\bmcp\b/.test(text)) {
    unresolved.push("MCP connectivity, authentication and plan entitlement are untested. Inspect the mcp-servers guide for dated official-server claims; no provider is confirmed for this requirement.");
  }
  const supportedWords = new Set([
    ...providerWords,
    ...words(
      Object.values(vocabulary).flat().join(" ") +
        " a an the my i to for with and need agent agents give run without credit card no free cost zero ongoing allowance require requires required measured measurement benchmarked timing evidence gpu using on customers across conversations help me want can please do use create find tools tool service services hosted managed cloud of has in api",
    ),
  ]);
  const remainingWords = words(capabilityRequest.rest).filter(
    (word) => !supportedWords.has(word),
  );
  if (remainingWords.length)
    unresolved.push(
      "Some wording is outside the supported task and requirement vocabulary. Refine the filters or verify the additional details in the sources.",
    );
  if (!filters.category && categories.length > 1)
    unresolved.push(
      "Choose one building block first. This request mentions multiple categories.",
    );
  if (
    /\b(hipaa|soc ?2|gdpr|data residency|guaranteed|sla|firefox|webkit|persistent|persistence|snapshots?|self.host|byoc|concurrency|concurrent|region|under \$|budget|cheapest|fastest)\b/.test(
      capabilityRequest.rest,
    ) ||
    /\$\s*\d/.test(text)
  ) {
    unresolved.push(
      "This request includes a requirement outside the current matching filters. Inspect the linked guide or picker and verify that requirement before choosing.",
    );
  }
  return { requirements, unresolved };
}

export function findSolutions(data, query, filters = {}, now = new Date()) {
  const { requirements, unresolved } = interpretRequest(
    query,
    filters,
    data.providers.flatMap((provider) =>
      words(`${provider.id} ${provider.name}`),
    ),
  );
  const tokens = words(query).filter(
    (token) =>
      ![
        "a",
        "an",
        "the",
        "my",
        "i",
        "to",
        "for",
        "with",
        "and",
        "need",
        "agent",
        "agents",
        "give",
        "run",
        "without",
      ].includes(token),
  );
  const jobs = data.jobs ?? [];
  const relevantJobs = [...jobs, ...(data.referenceGuides ?? [])]
    .map((job) => ({
      job,
      score: ((job.keywords ?? []).some(keyword => keyword === query.trim().toLowerCase()) ? 100 : 0) + words(`${job.title} ${job.description}`).filter((word) =>
        tokens.includes(word),
      ).length,
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.job.id.localeCompare(b.job.id))
    .slice(0, 3)
    .map(({ job }) => ({
      id: job.id,
      title: job.title,
      url: job.url,
      description: job.description,
    }));
  const taskJob = jobs.find((job) => job.id === requirements.task);
  const taskOptions = taskJob ? decide(taskJob, {}, now).options : [];
  const candidates = data.providers
    .flatMap((provider) => {
      const inCategory =
        requirements.category !== "any" &&
        provider.categories.includes(requirements.category);
      if (requirements.category !== "any" && !inCategory) return [];
      const haystack =
        `${provider.id} ${provider.name} ${provider.claims.description.value}`.toLowerCase();
      const score =
        tokens.filter((token) => words(haystack).includes(token)).length +
        (inCategory ? 3 : 0) +
        (query.toLowerCase().trim() === provider.name.toLowerCase() ? 10 : 0);
      if (query.trim() && score === 0) return [];
      const missing = [...unresolved],
        reasons = [];
      if (inCategory)
        reasons.push(
          `Listed in ${data.categories.find((category) => category.id === requirements.category)?.title ?? requirements.category}.`,
        );
      else reasons.push("Provider name or purpose matches your search.");
      if (requirements.task) {
        const option = taskOptions.find((option) => option.id === provider.id);
        if (option?.status !== "qualifies")
          missing.push(
            "Current task-specific compatibility needs confirmation.",
          );
        else reasons.push(option.when);
      }
      if (state(provider, "description", now) !== "confirmed")
        missing.push("Purpose evidence needs review.");
      if (state(provider, "agent_instructions", now) !== "confirmed")
        missing.push("Setup documentation needs review.");
      const access = provider.claims.free_access;
      const currentAccess = state(provider, "free_access", now) === "confirmed";
      if (requirements.card === "no") {
        if (!currentAccess || access.card_required !== "no")
          missing.push("Current no-card eligibility is unconfirmed.");
        else reasons.push("Saved access terms state no card required.");
      }
      if (requirements.access === "ongoing") {
        if (
          !currentAccess ||
          !["free_plan", "recurring_allowance"].includes(access.value)
        )
          missing.push("Current ongoing free allowance is unconfirmed.");
        else
          reasons.push(
            "Saved terms include a standing free plan or recurring allowance.",
          );
      }
      if (requirements.measured === "yes") {
        if (!provider.measurement)
          missing.push("No saved measurement for this provider.");
        else
          reasons.push(
            `Saved measurement dated ${provider.measurement.measured_at}.`,
          );
      }
      if (requirements.gpu === "yes") {
        const facet = provider.facets?.gpu;
        if (
          facet?.state !== "yes" ||
          state(provider, facet?.evidence?.field ?? "description", now) !==
            "confirmed"
        )
          missing.push("Current sandbox GPU capability is unconfirmed.");
        else reasons.push(facet.detail);
      }
      const capabilities = matchCapabilities(provider, requirements.capabilities, requirements.access, now);
      for (const capability of capabilities) {
        (capability.status === "supported" ? reasons : missing).push(capability.detail);
      }
      return [
        {
          capabilities,
          id: provider.id,
          name: provider.name,
          description: provider.claims.description.value,
          url: `/p/${provider.id}/`,
          setup_url: `/p/${provider.id}/#agent-instructions`,
          status: missing.length ? "needs_verification" : "matches",
          reasons,
          missing,
          score,
          pricing: {
            value: provider.claims.pricing.value,
            state: state(provider, "pricing", now),
            source_url: provider.claims.pricing.evidence.url,
          },
          access: {
            value: access.value,
            card_required: access.card_required ?? "unknown",
            state: state(provider, "free_access", now),
            scope: access.scope,
          },
          evidence: Object.fromEntries(
            Object.entries(provider.claims).map(([field, claim]) => [
              field,
              {
                state: state(provider, field, now),
                verified_at: claim.verified_at,
                review_after: claim.review_after,
                source_url: claim.evidence.url,
              },
            ]),
          ),
          facets: provider.facets ?? {},
          measurement: provider.measurement ?? null,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.status === "matches") - Number(a.status === "matches") ||
        b.score - a.score ||
        a.name.localeCompare(b.name),
    );
  const matching = candidates.filter((item) => item.status === "matches");
  return {
    schema_version: 1,
    source_url: "https://agentinfraindex.com/find/",
    as_of: now.toISOString(),
    query,
    requirements,
    unresolved,
    status: unresolved.length
      ? "needs_clarification"
      : matching.length
        ? "shortlist"
        : "insufficient_evidence",
    total_matches: matching.length,
    total_candidates: candidates.length,
    results: candidates.slice(0, 6).map(({ score, ...item }) => item),
    guides: relevantJobs,
    limits: solutionLimits,
    next_step: unresolved.length
      ? "Review the additional requirements before choosing."
      : "Read the fit and source dates, then open or copy setup instructions.",
  };
}

export function getSetupInstructions(data, slug, now = new Date()) {
  const provider = data.providers.find((provider) => provider.id === slug);
  if (!provider)
    return {
      error: "unknown_provider",
      source_url: "https://agentinfraindex.com/find/",
      limits: solutionLimits,
    };
  const claim = provider.claims.agent_instructions;
  return {
    source_url: `https://agentinfraindex.com/p/${slug}/#agent-instructions`,
    provider: slug,
    status: state(provider, "agent_instructions", now),
    verified_at: claim.verified_at,
    review_after: claim.review_after,
    sources: claim.evidence.sources ?? [
      { url: claim.evidence.url, label: "Official documentation" },
    ],
    instructions: agentInstructions(
      provider,
      provider.contexts?.agent_instructions,
      now,
    ),
    limits: solutionLimits,
  };
}

export const solutionFilters = {
  category: ["any", ...Object.keys(vocabulary)],
  card: ["any", "no"],
  access: ["any", "ongoing"],
  measured: ["any", "yes"],
  gpu: ["any", "yes"],
};
export function parseSolutionQuery(params) {
  const seen = new Set(),
    filters = {};
  let query = "";
  for (const [key, value] of params) {
    if (seen.has(key)) return null;
    seen.add(key);
    if (key === "q") {
      if (value.length > 160 || /[\u0000-\u001f\u007f]/.test(value))
        return null;
      query = value.trim();
    } else if (
      Object.hasOwn(solutionFilters, key) &&
      solutionFilters[key].includes(value)
    )
      filters[key] = value;
    else return null;
  }
  return { query, filters };
}
