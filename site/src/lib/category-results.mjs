import { createHash } from 'node:crypto';
import { scaleLinear } from 'd3-scale';
import { seconds } from './benchmarks.mjs';
import { providerResultsPages } from './provider-results.mjs';
import { csv } from './csv.mjs';
import { SITE, publisher } from './seo.mjs';

export const categoryResultsUpdated = '2026-11-23';
export const boardEmbedsUpdated = '2026-11-24';
// This production alias follows main and preserves revalidation headers. The
// custom domain's browser TTL overrides them; keep attribution canonical there.
export const boardImageOrigin = 'https://agent-infra-index.pages.dev';
export const boardDefinitions = [
  { slug: 'browsers', category: 'browser', kind: 'browser', title: 'Cloud browser benchmark results' },
  { slug: 'sandboxes', category: 'sandboxes', kind: 'sandbox', title: 'Sandbox benchmark results' },
];
export const boardLimits = 'Small samples; default resources and regions differ. Timing percentiles use successful samples only; total excludes teardown. Compare only matching workflows and method versions. Reference-page errors are not provider failures. Costs are not measured.';
export const boardPermission = 'Free to use with credit and a link to the board and saved batch pages.';
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export function categoryResults(slug, snapshots) {
  const definition = boardDefinitions.find(board => board.slug === slug);
  if (!definition) return null;
  // Filter the workflow before selecting by measurement date. Never pool batches
  // or fall back to an older success when the latest public batch has failures.
  const pages = providerResultsPages(snapshots.filter(s => s.result.kind === definition.kind));
  if (!pages.length) return null;
  const rows = pages.map(page => {
    const { provider, result, method, week } = page.snapshot;
    return { provider: provider.id, name: provider.name, results_url: page.url,
      week, measured_at: result.date, method_version: method.version,
      completed: page.completed, recorded: page.recorded,
      total_ms_p50: result.summary.total_ms_p50 ?? null,
      total_ms_p90: result.summary.total_ms_p90 ?? null,
      create_ms_p50: result.summary.create_ms_p50 ?? null,
      next_retest_due: page.schedule.next_due, next_retest: page.schedule.next_retest,
      error_counts: { ...result.summary.error_counts }, stop_reason: result.stop_reason ?? null,
      batch_url: SITE + page.batchPath, snapshot_url: SITE + page.jsonUrl,
      method_steps: [...method.steps], limits: method.limits, caveat: provider.caveat,
    };
  });
  const dates = rows.map(row => row.measured_at).sort();
  const firstDate = dates[0], lastDate = dates.at(-1);
  const dateLabel = firstDate.slice(0, 10) === lastDate.slice(0, 10)
    ? `Batches measured ${firstDate.slice(0, 10)} UTC`
    : `Batches from ${firstDate.slice(0, 10)} to ${lastDate.slice(0, 10)} UTC`;
  const weeksDiffer = new Set(rows.map(row => row.week)).size > 1;
  const dateNote = `${dateLabel}; ${weeksDiffer ? 'weeks differ' : 'same saved week'}.`;
  const path = `/benchmarks/${slug}/`, url = SITE + path;
  const jsonUrl = `/data/benchmarks/boards/${slug}.json`, csvUrl = `/data/benchmarks/boards/${slug}.csv`;
  const license = url + '#reuse-permission';
  const citation = `Agent Infra Index. ${definition.title}. ${dateNote} Latest saved batch per provider: ${rows.map(row => `${row.name}, ${row.week}, ${row.measured_at}, method v${row.method_version}, ${row.completed}/${row.recorded} completed, total p50 ${seconds(row.total_ms_p50)}, p90 ${seconds(row.total_ms_p90)}`).join('; ')}. ${url}`;
  const data = { schema_version: 1, workflow: definition.kind, title: definition.title, url,
    temporalCoverage: firstDate === lastDate ? firstDate : `${firstDate}/${lastDate}`,
    date_note: dateNote, limits: boardLimits, citation, reuse_permission: boardPermission, license, rows };
  const dataset = { '@context': 'https://schema.org', '@type': 'Dataset', '@id': url + '#dataset',
    name: definition.title, url, description: `${dateNote} Latest saved batch per provider, alphabetical. ${boardLimits}`,
    temporalCoverage: data.temporalCoverage, creator: publisher, license, isAccessibleForFree: true,
    about: rows.map(row => ({ '@type': 'Organization', name: row.name, url: row.results_url })),
    measurementTechnique: [...new Set(rows.map(row => `Method v${row.method_version} (${definition.kind}): ${row.method_steps.join(' ')} ${row.limits}`))],
    variableMeasured: rows.flatMap(row => [
      ...['completed', 'recorded'].map(key => ({ '@type': 'PropertyValue', name: `${row.name} — ${key} samples, ${row.measured_at}, method v${row.method_version}`, value: row[key], unitText: 'samples' })),
      ...['total_ms_p50', 'total_ms_p90', 'create_ms_p50'].filter(key => Number.isFinite(row[key])).map(key => ({ '@type': 'PropertyValue', name: `${row.name} — ${key}, ${row.measured_at}, method v${row.method_version}`, value: row[key], unitText: 'milliseconds' })),
    ]),
    isBasedOn: rows.map(row => row.batch_url),
    distribution: [
      { '@type': 'DataDownload', name: 'Board rows and saved batch sources', encodingFormat: 'application/json', contentUrl: SITE + jsonUrl },
      { '@type': 'DataDownload', name: 'One row per provider, exact saved milliseconds', encodingFormat: 'text/csv', contentUrl: SITE + csvUrl },
    ],
  };
  const columns = ['provider', 'name', 'results_url', 'week', 'measured_at', 'method_version', 'completed', 'recorded', 'total_ms_p50', 'total_ms_p90', 'create_ms_p50', 'next_retest_due', 'next_retest', 'error_counts', 'stop_reason', 'batch_url', 'snapshot_url', 'method_steps', 'limits', 'caveat'];
  const summaryCsv = csv(columns, rows.map(row => columns.map(key => typeof row[key] === 'object' && row[key] !== null ? JSON.stringify(row[key]) : row[key])));
  const board = { ...definition, path, url, rows, dateNote, data, citation, license, jsonUrl, csvUrl, dataset, summaryCsv,
    updated: [categoryResultsUpdated, boardEmbedsUpdated, lastDate].sort().at(-1) };
  const svg = boardChart(board);
  const hash = createHash('sha256').update(svg).digest('hex').slice(0, 16);
  const chartUrl = `/images/benchmarks/board-${slug}-${hash}.png`;
  const embedChartUrl = `/images/benchmarks/board-${slug}.png`;
  const alt = `${definition.title}. ${dateNote} Alphabetical providers; dots show total p50 and ticks total p90 in seconds. Displayed timings are rounded to two decimal seconds; raw saved milliseconds, dates, sample counts and source links are in the table and downloads. ${boardLimits}`;
  const preview = { url: SITE + chartUrl, width: 1200, height: 675, alt };
  return { ...board, svg, chartUrl, embedChartUrl, alt, preview };
}

export function categoryResultsBoards(snapshots) {
  return boardDefinitions.map(board => categoryResults(board.slug, snapshots)).filter(board => board !== null);
}

export function boardEmbedSnippets(board) {
  const image = boardImageOrigin + board.embedChartUrl;
  const link = board.url;
  // A pasted attribution is static even though the image follows saved releases.
  // Label its dates explicitly so a future image never inherits an old claim.
  const attribution = `Agent Infra Index — ${board.title}. At copy time: ${board.dateNote}`;
  const refresh = 'Chart updates with new saved batches; follow the board for current dates.';
  const alt = `${board.title}. Latest saved batches, alphabetical; measurement dates, sample counts and limits appear on the chart.`;
  return { image, link, attribution, refresh,
    html: `<a href="${link}"><img src="${image}" alt="${xml(alt)}" width="1200" height="675" style="max-width:100%;height:auto" /></a>\n<p>Agent Infra Index — <a href="${link}">${xml(board.title)}</a>. At copy time: <a href="${link}#saved-sources">${xml(board.dateNote)}</a> ${refresh} <a href="${link}#board-limits">See limits</a>.</p>`,
    markdown: `[![${alt}](${image})](${link})\n\nAgent Infra Index — [${board.title}](${link}). At copy time: [${board.dateNote}](${link}#saved-sources) ${refresh} [See limits](${link}#board-limits).`,
  };
}

function boardChart(board) {
  const max = Math.max(1, ...board.rows.flatMap(row => [row.total_ms_p50, row.total_ms_p90].filter(Number.isFinite))) / 1000;
  const x = scaleLinear().domain([0, max]).nice(4).range([365, 708]);
  const gap = Math.min(86, 288 / Math.max(1, board.rows.length - 1));
  const axisY = 196 + (board.rows.length - 1) * gap + 36;
  const reference = board.rows.filter(row => row.error_counts.reference).map(row => `${row.name}: ${row.error_counts.reference} reference-page ${row.error_counts.reference === 1 ? 'error' : 'errors'}`).join('; ');
  const marks = board.rows.map((row, index) => {
    const y = 196 + index * gap;
    const hasTiming = Number.isFinite(row.total_ms_p50) && Number.isFinite(row.total_ms_p90);
    return `<g><text x="40" y="${y}" font-size="18" font-weight="700">${xml(row.name)}</text>
      <text x="40" y="${y + 19}" font-size="12.5">${xml(row.measured_at.slice(0, 10))} · ${row.week} · v${row.method_version} · ${row.completed}/${row.recorded} completed</text>
      ${hasTiming ? `<path d="M${x(0)} ${y - 4}H${x(row.total_ms_p50 / 1000)}" stroke="#9aaba9" stroke-width="2"/><path d="M${x(row.total_ms_p50 / 1000)} ${y - 4}H${x(row.total_ms_p90 / 1000)}m0 -7v14" stroke="#25665a" stroke-width="3" fill="none"/><circle cx="${x(row.total_ms_p50 / 1000)}" cy="${y - 4}" r="5" fill="#25665a"/>` : `<text x="365" y="${y}" font-size="14">Timing unavailable</text>`}
      <text x="934" y="${y}" text-anchor="end" font-size="14">${seconds(row.total_ms_p50)}</text>
      <text x="1160" y="${y}" text-anchor="end" font-size="14">${seconds(row.total_ms_p90)}</text></g>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
    <rect width="1200" height="675" fill="#faf9f6"/><g font-family="Arial, Helvetica, sans-serif" fill="#253449">
    <text x="40" y="50" font-size="32" font-weight="700">${xml(board.title)}</text>
    <text x="40" y="82" font-size="18">${xml(board.dateNote)}</text>
    <circle cx="46" cy="112" r="5" fill="#25665a"/><text x="60" y="118" font-size="16">p50 · median</text>
    <path d="M214 105v14" stroke="#25665a" stroke-width="3"/><text x="228" y="118" font-size="16">p90 · 90th percentile</text>
    <text x="1160" y="118" text-anchor="end" font-size="15">Latest saved batch per provider · alphabetical</text>
    <g font-size="14" font-weight="700"><text x="40" y="157">Provider · date / week / method / samples</text>
    <text x="365" y="157">Total time</text><text x="934" y="157" text-anchor="end">Total p50</text><text x="1160" y="157" text-anchor="end">Total p90</text></g>
    ${x.ticks(4).map(tick => `<path d="M${x(tick)} 171V${axisY - 14}" stroke="#cdd4db" stroke-dasharray="2 4"/><text x="${x(tick)}" y="${axisY}" text-anchor="middle" font-size="13">${seconds(tick * 1000)}</text>`).join('')}
    ${marks}<text x="40" y="557" font-size="15">${xml(reference || 'Completed / recorded counts retain failed samples; see source batches for errors.')}</text>
    <text x="40" y="583" font-size="15">Small samples; default resources and regions differ. Successful samples only; total excludes teardown.</text>
    <text x="40" y="607" font-size="15">Compare matching workflows and methods. Reference-page errors are not provider failures. Costs not measured.</text>
    <text x="40" y="631" font-size="14">Displayed values are rounded to two decimal seconds; raw saved milliseconds are in downloads.</text>
    <text x="40" y="657" font-size="14" font-weight="700">agentinfraindex.com${board.path}</text></g></svg>`;
}
