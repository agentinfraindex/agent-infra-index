import { createHash } from 'node:crypto';
import { scaleLinear } from 'd3-scale';
import { seconds } from './benchmarks.mjs';

const stages = {
  browser: [['create_ms', 'Create & connect'], ['fixture_ms', 'Load fixture'], ['real_ms', 'Load reference'], ['extract_shot_ms', 'Extract & capture']],
  sandbox: [['create_ms', 'Create sandbox'], ['exec_ms', 'Run workload'], ['pip_ms', 'Install package'], ['cpu_ms', 'Hash data'], ['io_ms', 'Write & read']],
};
const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const hash = value => createHash('sha256').update(value).digest('hex');

export function batchTiming(snapshot) {
  const { provider, result, method, week } = snapshot;
  const completed = result.samples.filter(sample => sample.ok).length;
  const recorded = result.samples.length;
  const count = `${completed} of ${recorded} ${recorded === 1 ? 'sample' : 'samples'} completed`;
  const metrics = [...stages[result.kind], ['total_ms', 'Total']];
  const rows = metrics.map(([key, label]) => ({
    key, label, median: result.summary[`${key}_p50`], p90: result.summary[`${key}_p90`],
  })).filter(row => Number.isFinite(row.median) && Number.isFinite(row.p90));
  if (!recorded) return { count, rows: [], message: 'No samples were recorded.' };
  if (!completed) return { count, rows: [], message: 'No samples completed. Timing percentiles are unavailable.' };
  if (!rows.length) return { count, rows: [], message: 'No timing percentiles were recorded.' };

  // Provider identity alone sets the hue, independent of the week or other batches.
  const hue = parseInt(hash(provider.id).slice(0, 8), 16) % 360;
  const color = `hsl(${hue}, 50%, 30%)`;
  const max = Math.max(...rows.map(row => row.p90 / 1000));
  const x = scaleLinear().domain([0, max || 0.001]).nice(4).range([117, 349]);
  const ticks = x.ticks(4);
  const tickLabel = x.tickFormat(4);
  const axisY = 39 + rows.length * 27;
  const height = axisY + 20;
  const title = `${provider.name} · ${result.kind} timings · ${week}`;
  const desc = `${count}. Each row shows the median (dot) and 90th percentile (tick) in seconds for successful samples. Values are in the adjacent table.`;
  const id = 'timing-' + hash(JSON.stringify(snapshot)).slice(0, 16);
  const marks = rows.map(({ key, label, median, p90 }, i) => {
    const y = 42 + i * 27;
    const mid = x(median / 1000);
    const end = x(p90 / 1000);
    return `<g data-metric="${key}"><title>${xml(label)}: median ${seconds(median)}, p90 ${seconds(p90)}</title>
      <text x="0" y="${y + 4}" font-weight="${key === 'total_ms' ? 700 : 500}">${xml(label)}</text>
      <path d="M117 ${y}H${mid}" stroke="${color}" opacity=".37" stroke-width="2"/>
      <path d="M${mid} ${y}H${end}m0 -6v12" stroke="${color}" fill="none" stroke-width="2"/>
      <circle cx="${mid}" cy="${y}" r="4.5" fill="${color}"/></g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 364 ${height}" role="img" aria-labelledby="${id}-title" aria-describedby="${id}-desc">
    <title id="${id}-title">${xml(title)}</title><desc id="${id}-desc">${xml(desc)}</desc>
    <g font-family="Arial, Helvetica, sans-serif" font-size="14.5" fill="#253449">
      <circle cx="5" cy="10" r="4.5" fill="${color}"/><text x="16" y="14">Median</text>
      <path d="M83 4v12" stroke="${color}" stroke-width="2"/><text x="94" y="14">90th percentile</text>
      <text x="357" y="14" text-anchor="end" fill="#49596a">Seconds</text>
      ${ticks.map(tick => `<path d="M${x(tick)} 26V${axisY - 8}" stroke="#cdd4db" stroke-dasharray="2 3"/>
      <text x="${x(tick)}" y="${axisY + 8}" text-anchor="middle" fill="#49596a">${tickLabel(tick)}</text>`).join('')}
      ${marks.join('')}
    </g></svg>`;
  const measured = new Date(result.date).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const footer = method.version === 2 ? 'Successful samples only. Total excludes teardown.' : 'Initial method. Cleanup was unverified.';
  const exportHeight = height + 110;
  const downloadSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="394" height="${exportHeight}" viewBox="0 0 394 ${exportHeight}">
    <rect width="100%" height="100%" fill="white"/><g font-family="Arial, Helvetica, sans-serif" fill="#253449">
    <text x="15" y="24" font-size="15" font-weight="700">${xml(title)}</text>
    <text x="15" y="43" font-size="11">${measured} · Method v${method.version} · ${count}</text>
    <g transform="translate(15 56)">${svg.replace('<svg ', `<svg width="364" height="${height}" `)}</g>
    <text x="15" y="${height + 78}" font-size="12">${footer}</text>
    <text x="15" y="${height + 96}" font-size="11">agentinfraindex.com/benchmarks/weeks/${week}/</text></g></svg>`;
  const filename = `timings-${week}-${provider.id}-${hash(downloadSvg).slice(0, 16)}`;
  return { count, rows, color, svg, downloadSvg, filename, url: `/images/benchmarks/${filename}.png` };
}
