import { capabilityLabels, capabilityValue } from "./capabilities.mjs";
import { withOutboundUtm } from "./outbound-utm.mjs";
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );

function evidenceHtml(evidence) {
  return Object.entries(evidence)
    .map(
      ([field, claim]) => `
    <p>
      <strong>${escape(field.replaceAll("_", " "))}</strong> · ${escape(claim.state.replaceAll("_", " "))}<br>
      Checked ${escape(claim.verified_at ?? "unknown")} · review by ${escape(claim.review_after ?? "unknown")}<br>
      <a href="${escape(withOutboundUtm(claim.source_url))}">Official source</a>
    </p>`,
    )
    .join("");
}

function resultHtml(result) {
  const openQuestions = result.missing.length
    ? `
    <details>
      <summary>${result.missing.length} open question${result.missing.length === 1 ? "" : "s"}</summary>
      <ul>${result.missing.map((reason) => `<li>${escape(reason)}</li>`).join("")}</ul>
    </details>`
    : "";
  const measurement = result.measurement
    ? `
    <p>Saved batch ${escape(result.measurement.measured_at)}.
      <a href="${escape(withOutboundUtm(result.measurement.results_url))}">Measurement and limits</a>
    </p>`
    : "";
  return `
    <article class="solution-card" data-analytics-provider="${escape(result.id)}">
      <p class="solution-status">${result.status === "matches" ? "Matches checked requirements" : "Needs verification"}</p>
      <h3><a href="${result.url}">${escape(result.name)}</a></h3>
      <p class="solution-purpose">${escape(result.description)}</p>
      <ul>${result.reasons.map((reason) => `<li>${escape(reason)}</li>`).join("")}</ul>
      ${openQuestions}
      <p class="solution-price">
        ${escape(result.pricing.value ?? "Pricing unconfirmed")}<br>
        <small>${escape(result.pricing.state.replaceAll("_", " "))}</small>
      </p>
      <details><summary>Sources and dates</summary>${evidenceHtml(result.evidence)}${(result.capabilities ?? []).map(capability => `<h4>${escape(capability.label)}: ${escape(capability.status)}</h4>${capability.evidence.map(record => `<p>${escape(record.scope)}<br>Saved evidence: ${escape(record.evidence.quote)}<br>${escape(record.state)} · checked ${escape(record.verified_at)} · review by ${escape(record.review_after)}<br><a href="${escape(withOutboundUtm(record.evidence.url))}">Official source</a></p>`).join("") || "<p>No scoped evidence saved.</p>"}`).join("")}${measurement}</details>
      <div class="solution-actions">
        <a href="${result.setup_url}">Get started →</a>
        <button type="button" data-copy-setup="${result.id}" hidden>Copy agent instructions</button>
      </div>
      <p data-copy-status role="status" aria-live="polite"></p>
      <pre data-copy-fallback hidden tabindex="0"></pre>
    </article>`;
}

export function solutionHtml(answer) {
  if (!answer.query && answer.requirements.category === "any") {
    return '<p class="find-intro">Describe one task, or choose a building block to explore.</p>';
  }
  const taskLabels = {
    "short-python-sandbox": "Reviewed Python workflow",
    "managed-playwright": "Reviewed Playwright workflow",
    "persistent-agent-memory": "Reviewed memory workflow",
    "agent-email-inbox": "Reviewed inbox workflow",
  };
  const labels = {
    category: answer.requirements.category.replaceAll("-", " "),
    card: "No card required",
    access: "Ongoing free allowance",
    measured: "Saved measurement required",
    gpu: "Stated GPU capability",
    task: taskLabels[answer.requirements.task],
  };
  const requirements = Object.entries(answer.requirements)
    .filter(([key, value]) => key !== "capabilities" && value && value !== "any")
    .map(([key]) => labels[key])
    .concat((answer.requirements.capabilities ?? []).map(item => `${capabilityLabels[item.kind]}: ${capabilityValue(item.value)}`))
    .join(" · ");
  let summary = "More evidence needed";
  if (answer.status === "needs_clarification")
    summary = "Your request needs a closer look";
  else if (answer.total_matches)
    summary = `${answer.total_matches} research match${answer.total_matches === 1 ? "" : "es"}`;
  const guides = answer.guides.length
    ? `
    <div class="find-guides"><h2>Read the task guide</h2>
      ${answer.guides.map((guide) => `<p><a href="${guide.url}" data-analytics-guide="${escape(guide.id)}">${escape(guide.title)}</a> — ${escape(guide.description)}</p>`).join("")}
    </div>`
    : "";
  return `
    <div class="find-summary">
      <h2>${escape(summary)}</h2>
      <p>${escape(requirements || "Matching names and purposes")}</p>
      <p>Sorted by task relevance.</p>
      ${answer.unresolved.map((text) => `<p>${escape(text)}</p>`).join("")}
    </div>
    <div class="solution-grid">${answer.results.map(resultHtml).join("")}</div>
    ${!answer.results.length ? "<p>Try a simpler task or browse the categories below. You can also suggest a missing provider.</p>" : ""}
    ${guides}
    <p class="find-limits">${escape(answer.limits)}</p>`;
}

export function solutionMarkdown(answer) {
  const results = answer.results
    .map(
      (result) => `
## ${result.name}

${result.description}

${result.status}
${result.reasons.join("\n")}
${result.missing.join("\n")}

Pricing (${result.pricing.state}): ${result.pricing.value ?? "unknown"}

${Object.entries(result.evidence)
  .map(
    ([field, claim]) =>
      `- ${field}: ${claim.state}; checked ${claim.verified_at ?? "unknown"}; review by ${claim.review_after ?? "unknown"}; ${claim.source_url}`,
  )
  .join("\n")}

${(result.capabilities ?? []).map(capability => `- ${capability.label}: ${capability.status}\n${capability.evidence.map(record => `  - ${record.scope}; ${record.state}; checked ${record.verified_at}; review by ${record.review_after}; saved evidence: ${record.evidence.quote}; ${record.evidence.url}`).join("\n")}`).join("\n")}

[Get started](https://agentinfraindex.com${result.setup_url})
[Setup JSON](https://agentinfraindex.com/api/setup?provider=${result.id})`,
    )
    .join("\n");
  return `# Find infrastructure for your task

${answer.query}

Status: ${answer.status}
Checked at ${answer.as_of}

Requirements: ${JSON.stringify(answer.requirements)}

${answer.unresolved.join("\n")}
${results}

${answer.guides.map((guide) => `[${guide.title}](https://agentinfraindex.com${guide.url})`).join("\n")}

${answer.limits}
`;
}
