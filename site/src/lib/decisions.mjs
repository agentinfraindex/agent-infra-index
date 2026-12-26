import { claimState } from './claims.mjs';
import { withOutboundUtm } from "./outbound-utm.mjs";

export const measurementLimits = 'Saved results are small batches. Default resources and regions differ. Median times use completed samples and exclude teardown.';

export const constraints = {
  access: ['any', 'free-plan', 'recurring-allowance'],
  evidence: ['any', 'measured'],
};

export function readConstraints(params) {
  const values = {};
  for (const key of Object.keys(constraints)) {
    const matches = params.getAll(key);
    if (matches.length > 1 || (matches.length === 1 && !constraints[key].includes(matches[0]))) return null;
    if (matches.length) values[key] = matches[0];
  }
  return values;
}

export function decide(job, { access = 'any', evidence = 'any' } = {}, now = new Date()) {
  const { costExample, additionalCostExamples, ...task } = job;
  const currentCost = example => example && claimState(example, { now }) === 'confirmed'
    && now.toISOString().slice(0, 10) < example.pricing_review_after
    ? { ...example, estimated_compute_usd:
      (example.vcpus * example.usd_per_vcpu_hour + example.memory_gib * example.usd_per_gib_hour)
      * example.billed_seconds / 3600 }
    : null;
  const costs = [costExample, ...(additionalCostExamples ?? [])].map(currentCost).filter(Boolean);
  // A partial set must never turn a stale contender into a new price winner.
  const sameWorkload = costs.length > 0 && costs.length === job.options.length && costs.every(cost =>
    ['vcpus', 'memory_gib', 'billed_seconds'].every(key => cost[key] === costs[0][key]))
    && new Set(costs.map(cost => cost.provider)).size === costs.length
    && job.options.every(option => costs.some(cost => cost.provider === option.name));
  const minimum = sameWorkload ? Math.min(...costs.map(cost => cost.estimated_compute_usd)) : null;
  const costComparison = job.compareCosts ? (sameWorkload ? {
    status: 'calculated', providers: costs.map(cost => cost.provider),
    lowest: costs.filter(cost => Math.abs(cost.estimated_compute_usd - minimum) < 1e-12).map(cost => cost.provider),
    estimated_compute_usd: minimum, vcpus: costs[0].vcpus, memory_gib: costs[0].memory_gib,
    billed_seconds: costs[0].billed_seconds,
  } : { status: 'insufficient_evidence' }) : null;
  const options = job.options.map(option => {
    const guide = claimState(option.guide, { now });
    const freeAccess = claimState(option.freeAccess, { now });
    const { condition, ...accessClaim } = option.freeAccess;
    const reasons = [];
    if (guide !== 'confirmed') reasons.push('Setup evidence needs verification.');
    if (job.evidenceRequirements?.includes('freeAccess') && freeAccess !== 'confirmed') reasons.push('This task requires current free-access evidence.');
    const pricing = option.pricing ? { ...option.pricing, state: claimState(option.pricing, { now }) } : null;
    if (job.evidenceRequirements?.includes('pricing') && pricing?.state !== 'confirmed') reasons.push('This task requires current pricing evidence.');
    if (job.compareCosts && costComparison.status !== 'calculated') reasons.push('This comparison requires current rates for every stated option and the same workload.');
    if (access !== 'any' && freeAccess !== 'confirmed') reasons.push('Free-access evidence needs verification.');
    else if (access === 'free-plan' && option.freeAccess.value !== 'free_plan') reasons.push('A standing free plan is required.');
    else if (access === 'recurring-allowance' && !['free_plan', 'recurring_allowance'].includes(option.freeAccess.value)) reasons.push('A standing free plan or recurring allowance is required.');
    const batch = option.batch && Date.parse(option.batch.date) <= +now ? option.batch : null;
    if ((evidence === 'measured' || job.evidenceRequirements?.includes('measurement')) && !batch) reasons.push('A saved measurement for this workflow is required.');
    if (job.evidenceRequirements?.includes('sandboxStages') && !(batch?.method === 2
      && ['create_ms', 'exec_ms'].every(metric => ['p50', 'p90'].every(percentile =>
        Number.isFinite(batch.stages?.[metric]?.[percentile]) && batch.stages[metric][percentile] >= 0)))) {
      reasons.push('This task requires method-v2 create and execution stage measurements.');
    }
    return {
      ...option,
      when: reasons.length ? null : option.when,
      batch,
      guide: { ...option.guide, state: guide },
      ...(pricing ? { pricing } : {}),
      freeAccess: { ...accessClaim, state: freeAccess, ...(freeAccess === 'confirmed' && condition ? { condition } : {}) },
      status: reasons.length ? 'unresolved' : 'qualifies',
      reasons,
    };
  });
  return { ...task, ...(Object.hasOwn(job, 'costExample') ? { costExample: currentCost(costExample) } : {}),
    ...(additionalCostExamples ? { additionalCostExamples: additionalCostExamples.map(currentCost).filter(Boolean) } : {}),
    ...(costComparison ? { costComparison } : {}),
    constraints: { access, evidence }, options,
    status: options.some(option => option.status === 'qualifies') ? 'shortlist' : 'insufficient_evidence' };
}

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const costText = cost => `${cost.provider}: about $${cost.estimated_compute_usd.toFixed(5)} in compute for ${cost.billed_seconds} billed seconds at ${cost.vcpus} vCPU and ${cost.memory_gib} GiB RAM. Uses $${cost.usd_per_vcpu_hour} per vCPU-hour and $${cost.usd_per_gib_hour} per GiB-hour at published USD list rates. ${cost.billing_note ?? 'Count resource reservation time through startup, idle time and stopping.'} Excludes plan fees, storage, other charges, taxes and credits. Rates checked ${cost.verified_at} UTC.`;
const currentCosts = decision => [decision.costExample, ...(decision.additionalCostExamples ?? [])].filter(Boolean);
const accessLabels = {
  free_plan: 'Standing free plan', recurring_allowance: 'Recurring allowance', intro_credit: 'Introductory credit',
  free_beta: 'Free during beta',
  trial: 'Trial', paid_only: 'Paid access', free_software: 'Free software', free_listing: 'Free listing',
};
const accessLabel = option => option.freeAccess.state === 'confirmed'
  ? accessLabels[option.freeAccess.value] ?? 'Verify with provider' : 'Verify with provider';
const accessText = option => [accessLabel(option), option.freeAccess.condition].filter(Boolean).join(' · ');
const batchLabel = batch => batch ? `${batch.completed}/${batch.samples} completed` : 'No saved measurement';

const costUnavailable = 'A current compute estimate requires verified pricing. Check the vendor’s billing terms before budgeting.';
const noRecommendation = 'Available evidence is insufficient for a current recommendation under these filters.';
const costComparisonText = comparison => comparison?.status === 'calculated'
  ? `${comparison.lowest.join(' and ')} ${comparison.lowest.length > 1 ? 'tie for the lowest estimated compute charge' : 'has the lowest estimated compute charge'} among ${comparison.providers.join(', ')}: about $${comparison.estimated_compute_usd.toFixed(5)} for ${comparison.billed_seconds} billed seconds at ${comparison.vcpus} vCPU and ${comparison.memory_gib} GiB RAM. Calculated list-rate compute only, not a measured bill or a market-wide price ranking.`
  : 'The cost comparison is unavailable until all three rate sets and workload assumptions have current evidence.';
const stagesText = batch => batch?.stages ? Object.entries(batch.stages).map(([key, values]) =>
  `${key === 'create_ms' ? 'Create' : 'Exec'} p50/p90: ${values.p50 == null ? 'unavailable' : `${(values.p50 / 1000).toFixed(3)} s`} / ${values.p90 == null ? 'unavailable' : `${(values.p90 / 1000).toFixed(3)} s`}.`).join(' ') : '';
const accessEvidenceText = option => option.freeAccess.state === 'confirmed'
  ? Object.values(option.freeAccess.scope ?? {}).join(' ') : 'Saved access terms need verification before relying on this offer.';
const pricingEvidenceText = option => option.pricing.state === 'confirmed'
  ? [option.pricing.value, ...Object.values(option.pricing.scope ?? {})].filter(Boolean).join(' ')
  : 'Needs verification. No current price is confirmed for this workflow; check the official billing terms before budgeting.';

export function decisionSummaryHtml(decision) {
  const options = decision.options.filter(option => option.status === 'qualifies');
  return `<h2>Which fits your task?</h2>${decision.compareCosts ? `<p>${escape(costComparisonText(decision.costComparison))}</p>` : ''}${options.length
    ? `<ul>${options.map(option => `<li>${escape(option.when)}</li>`).join('')}</ul>`
    : `<p>${noRecommendation}</p>`}${decision.disqualifiers ? `<p>${escape(decision.disqualifiers)}</p>` : ''}`;
}

export function decisionHtml(decision) {
  const cards = decision.options.map(option => {
    const batch = option.batch;
    const sample = batch ? `${batch.completed}/${batch.samples} completed. ${batch.p50 == null ? '' : `Median ${(batch.p50 / 1000).toFixed(2)} s. `}${batch.referenceErrors ? `${batch.referenceErrors} reference-page errors. ` : ''}Method v${batch.method}. Measured <time datetime="${batch.date}">${batch.date.slice(0, 10)} UTC</time>. <a href="${batch.url}">Saved result and limits</a>.` : 'No saved measurement for this workflow.';
    const evidence = `<a data-analytics-evidence href="${escape(withOutboundUtm(option.guide.url))}">Official setup source</a> · ${option.guide.verified_at ?? 'Unverified'} · review by ${option.guide.review_after ?? 'unknown'}`;
    return `<article class="content-card job-option" data-analytics-provider="${escape(option.id)}"><h2><a href="/p/${option.id}/">${escape(option.name)}</a></h2>
      <p>${escape(option.when ?? option.reasons.join(' '))}</p>
      <p class="muted">${evidence}</p><p>${sample}</p>
      ${batch?.stages ? `<p>Measured stages · ${escape(stagesText(batch))}</p>` : ''}
      <p>Documented access · ${escape(accessEvidenceText(option))}</p>
      <p><a data-analytics-evidence href="${escape(withOutboundUtm(option.freeAccess.url))}">Access source</a> · ${option.freeAccess.verified_at ?? 'Unverified'} · review by ${option.freeAccess.review_after ?? 'unknown'}${(option.freeAccess.sources ?? []).map(source => ` · <a data-analytics-evidence href="${escape(withOutboundUtm(source.url))}">${escape(source.label)}</a>`).join('')}</p>
      ${option.pricing ? `${Object.hasOwn(option.pricing, 'value') ? `<p>Pricing · ${escape(pricingEvidenceText(option))}</p>` : ''}<p><a data-analytics-evidence href="${escape(withOutboundUtm(option.pricing.url))}">Pricing source</a> · ${option.pricing.verified_at ?? 'Unverified'} · review by ${option.pricing.review_after ?? 'unknown'}</p>` : ''}
      <p><a href="/p/${option.id}/pricing/">Dated pricing and free access</a></p></article>`;
  });
  const comparison = decision.options.length ? `<section class="content-card job-option">
    <h2>Compare options</h2>
    <div class="job-table-scroll" tabindex="0" role="region" aria-label="Provider comparison">
      <table><caption>Current fit, free access and saved measurements</caption>
        <thead><tr><th scope="col">Provider</th><th scope="col">Fit</th><th scope="col">Access</th><th scope="col">Saved batch</th></tr></thead>
        <tbody>${decision.options.map(option => `<tr><th scope="row">${escape(option.name)}</th>
          <td>${option.when ? 'Fits' : 'No confirmed fit'}</td><td>${escape(accessText(option))}</td>
          <td>${option.batch ? `<a href="${escape(withOutboundUtm(option.batch.url))}">${batchLabel(option.batch)}</a>` : batchLabel(null)}</td></tr>`).join('')}</tbody>
      </table>
    </div>
  </section>` : '';
  const costs = currentCosts(decision);
  const costSection = Object.hasOwn(decision, 'costExample') ? `<section class="content-card job-option">
    <h2>What a short run could cost</h2>
    ${costs.length ? costs.map(cost => `<div><p>${escape(costText(cost))}</p>
    <p><a data-analytics-evidence href="${escape(withOutboundUtm(cost.source))}">Published rates</a>${cost.billing_source === cost.source ? '' : ` · <a data-analytics-evidence href="${escape(withOutboundUtm(cost.billing_source))}">Billing details</a>`}</p></div>`).join('') : `<p>${costUnavailable}</p>`}
    </section>` : '';
  return `${comparison}${cards.join('')}${costSection}`;
}

export function decisionMarkdown(decision) {
  const lines = [`# ${decision.title}`, '', decision.description, '', decision.requirements, '', `Filters: access = ${decision.constraints.access}, evidence = ${decision.constraints.evidence}.`, ''];
  const options = decision.options.filter(option => option.status === 'qualifies');
  lines.push('## Which fits your task?', '', ...(options.length ? options.map(option => `- ${option.when}`) : [noRecommendation]), '');
  if (decision.compareCosts) lines.push(costComparisonText(decision.costComparison), '');
  if (decision.disqualifiers) lines.push(decision.disqualifiers, '');
  if (decision.options.length) {
    lines.push('## Compare options', '', '| Provider | Fit | Access | Saved batch |', '| --- | --- | --- | --- |');
    for (const option of decision.options) {
      const batch = option.batch;
      lines.push(`| ${option.name.replaceAll('|', '\\|')} | ${option.when ? 'Fits' : 'No confirmed fit'} | ${accessText(option).replaceAll('|', '\\|')} | ${batch ? `[${batchLabel(batch)}](${batch.url})` : batchLabel(null)} |`);
    }
    lines.push('');
  }
  for (const option of decision.options) {
    const batch = option.batch;
    lines.push(`## ${option.name}`, '', option.when ?? option.reasons.join(' '), '',
      `[Official setup source](${option.guide.url}). Verified ${option.guide.verified_at ?? 'unknown'} | Review by ${option.guide.review_after ?? 'unknown'}.`,
      `[Dated pricing and free access](/p/${option.id}/pricing/).`, '',
      batch ? `${batch.completed}/${batch.samples} completed. ${batch.p50 == null ? '' : `Median ${(batch.p50 / 1000).toFixed(2)} s. `}${batch.referenceErrors ? `${batch.referenceErrors} reference-page errors. ` : ''}Method v${batch.method}. Measured ${batch.date.slice(0, 10)} UTC. [Saved result and limits](${batch.url}).` : 'No saved measurement for this workflow.', '');
    if (batch?.stages) lines.push(`Measured stages · ${stagesText(batch)}`, '');
    lines.push(`Documented access · ${accessEvidenceText(option)}`, '', `[Access source](${option.freeAccess.url}). Verified ${option.freeAccess.verified_at ?? 'unknown'} | Review by ${option.freeAccess.review_after ?? 'unknown'}.`, '');
    for (const source of option.freeAccess.sources ?? []) lines.push(`[${source.label}](${source.url})`, '');
    if (option.pricing) {
      if (Object.hasOwn(option.pricing, 'value')) lines.push(`Pricing · ${pricingEvidenceText(option)}`, '');
      lines.push(`[Pricing source](${option.pricing.url}). Verified ${option.pricing.verified_at ?? 'unknown'} | Review by ${option.pricing.review_after ?? 'unknown'}.`, '');
    }
  }
  if (Object.hasOwn(decision, 'costExample')) {
    const costs = currentCosts(decision);
    lines.push('## What a short run could cost', '');
    if (!costs.length) lines.push(costUnavailable, '');
    for (const cost of costs) {
      const details = cost.billing_source === cost.source ? '' : ` · [Billing details](${cost.billing_source})`;
      lines.push(costText(cost), '', `[Published rates](${cost.source})${details}`, '');
    }
  }
  if (decision.updated) lines.push(`Guide updated ${decision.updated} UTC.`, '');
  return [...lines, decision.limits, '', measurementLimits, '', '[All jobs](/jobs/)', ''].join('\n');
}
