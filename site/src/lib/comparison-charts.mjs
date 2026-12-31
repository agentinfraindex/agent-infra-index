import { scaleLinear, scaleLog } from 'd3-scale';

const xml = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const ink = '#1b3043', green = '#266655', muted = '#506171', gold = '#905b20', grid = '#cdd4db';
const colors = [green, '#3f5293', gold, '#8e405d', '#166680', '#654493'];
const label = (x, y, text, anchor = 'start', fill = ink, weight = 400) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-weight="${weight}" stroke="white" stroke-width="3" paint-order="stroke" fill="${fill}">${xml(text)}</text>`;
const line = (d, color = grid, width = 1, dash = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const dot = (x, y, color, r = 5, fill = color) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${color}" stroke-width="2"/>`;
const diamond = (x, y, color, fill = 'white') =>
  `<path d="M${x} ${y - 6}l6 6 -6 6 -6 -6Z" fill="${fill}" stroke="${color}" stroke-width="2"/>`;
const mark = (row, body) => `<g data-series="${xml(row.provider_id)}">${body}</g>`;
const svg = (width, height, title, desc, body, size = 15) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img">
    <title>${xml(title)}</title><desc>${xml(desc)}</desc>
    <g font-family="Arial, Helvetica, sans-serif" font-size="${size}">${body}</g></svg>`;

function searchPlot(data, rows, narrow) {
  const w = narrow ? 310 : 880, gap = narrow ? 84 : 62;
  const x = scaleLog().domain([1, 60]).range([narrow ? 17 : 156, w - 21]);
  const conditional = row => row.prices[0].kind === 'conditional';
  const sorted = [...rows].sort((a, b) => Number(conditional(a)) - Number(conditional(b)));
  const height = 32 + gap * rows.length;
  const axis = [1, 2, 5, 10, 25, 60].map(t =>
    line(`M${x(t)} 23V${height - 8}`, grid, 1, '2 4') + label(x(t), 15, '$' + t, 'middle', muted)).join('');
  const marks = sorted.map((row, i) => {
    const y = 32 + gap * i + (narrow ? 34 : 17);
    const title = row.name + (conditional(row) ? ' · derived' : '');
    return mark(row, label(0, narrow ? y - 17 : y + 5, title, 'start', ink, 600) + row.prices.map(p => {
      const left = x(p.min_usd);
      if (p.kind === 'range') {
        const right = x(p.max_usd), end = p.max_usd > 25;
        return line(`M${left} ${y - 6}v12m0 -6H${right}m0 -6v12`, green, 2.7)
          + label(end ? w - 3 : (left + right) / 2, y + 24, `${p.mode} $${p.min_usd}–$${p.max_usd}`, end ? 'end' : 'middle');
      }
      if (p.kind === 'starting_at') return diamond(left, y, green) + line(`M${left + 6} ${y}h21l-5 -5m5 5l-5 5`, green, 2)
        + label(left + 35, y + 5, 'from $' + p.min_usd);
      const derived = p.kind === 'conditional';
      const circle = dot(left, y, derived ? gold : green, 5, derived ? 'white' : green);
      if (row.prices.length === 1) return circle + label(left + 12, y + 5, '$' + p.usd + (derived ? ' top-up' : ''));
      return circle + (narrow
        ? label(left, y + 21, '$' + p.usd, 'middle') + label(left, y + 38, p.mode, 'middle', muted)
        : label(left, y + 25, p.mode + ' $' + p.usd, 'middle'));
    }).join(''));
  }).join('');
  return svg(w, height, data.title, data.summary + ' Dots show individual rates. Capped intervals show ranges. A hollow circle marks a conditional rate.', axis + marks, narrow ? 14 : 16);
}

function memoryPlot(data, rows, narrow) {
  const w = narrow ? 310 : 900, gap = narrow ? 72 : 43;
  const x = scaleLinear().domain([0, 130]).range([narrow ? 16 : 169, narrow ? 289 : 615]);
  let top = 30, marks = '';
  for (const metered of [true, false]) {
    const group = rows.filter(row => (row.commitment_kind === 'metered') === metered);
    if (!group.length) continue;
    marks += label(0, top + 16, metered ? 'Metered usage · no fixed fee' : 'Subscriptions and minimums', 'start', green, 600);
    top += 34;
    for (const row of group) {
      const value = row.monthly_fixed_amount, pos = x(value), y = top + (narrow ? 32 : 16);
      const minimum = row.commitment_kind === 'minimum';
      const price = '$' + value + (minimum ? ' minimum' : '');
      const shape = metered ? dot(pos, y, green, 5, 'white') : minimum ? diamond(pos, y, gold, gold) : dot(pos, y, ink);
      marks += mark(row, label(0, narrow ? y - 14 : y + 5, row.name, 'start', ink, 600)
        + line(`M${x(0)} ${y}H${x(130)}`, '#e6eae9') + (value ? line(`M${x(0)} ${y}H${pos}`, '#91aba6', 2) : '')
        + shape + label(narrow ? w - 1 : pos + 12, narrow ? y - 14 : y + 5, price, narrow ? 'end' : 'start')
        + label(narrow ? 0 : 663, narrow ? y + 23 : y + 5, row.included_usage_text, 'start', muted));
      top += gap;
    }
  }
  const axis = [0, 25, 50, 75, 100, 125].map(t =>
    label(x(t), 15, '$' + t, 'middle', muted) + line(`M${x(t)} 22V${top - 9}`, grid, 1, '2 4')).join('');
  return svg(w, top, data.title, data.summary + ' Hollow dots show metered plans, solid dots subscriptions and diamonds minimums.', axis + marks, narrow ? 14 : 16);
}

function axes(x, y, xticks, yticks, prefix) {
  const [left, right] = x.range(), [bottom, top] = y.range();
  return yticks.map(t => line(`M${left} ${y(t)}H${right}`, grid, 1, t ? '3 4' : '')
    + label(left - 7, y(t) + 5, prefix + t, 'end', muted)).join('')
    + xticks.map(t => line(`M${x(t)} ${top}V${bottom}`, grid, 1, t ? '2 5' : '')
      + label(x(t), bottom + 21, t, 'middle', muted)).join('');
}

const shortNames = {
  'browser-use-cloud': 'Browser Use', 'cloudflare-browser-rendering': 'Cloudflare', 'scrapfly-cloud-browser': 'Scrapfly',
};
function costPanel(data, title, rows, browser) {
  const w = browser ? 346 : 310, h = browser ? 264 : 174;
  const x = scaleLinear().domain([0, 400]).range([browser ? 36 : 43, browser ? 221 : 291]);
  // Prepaid hours can exceed the original $150 sandbox scale.
  const peak = Math.max(...rows.flatMap(row => row.points.map(p => p.usd ?? 0)));
  const ceiling = browser ? 90 : Math.max(150, Math.ceil(peak / 100) * 100);
  const y = scaleLinear().domain([0, ceiling]).range([h - 30, 16]);
  const axis = axes(x, y, [0, 100, 200, 300, 400], browser ? [0, 15, 30, 45, 60, 75, 90] : y.ticks(3), '$');
  const series = rows.map((row, i) => {
    const points = row.points.filter(p => p.usd !== null);
    const end = points.at(-1);
    return { row, points, color: colors[i], end, right: x(end.hours), top: y(end.usd) };
  });
  // Keep labels apart even when two plans have the same final cost.
  let bottom = h - 30;
  for (const s of [...series].sort((a, b) => b.top - a.top)) {
    s.labelY = Math.min(s.top, bottom);
    bottom = s.labelY - 21;
  }
  const marks = series.map(({ row, points, color, right, top, labelY }) => {
    const d = points.map(({ hours, usd }, i) => `${i ? 'L' : 'M'}${x(hours)} ${y(usd)}`).join('');
    const bend = points.find(p => p.hours && p.hours === row.included_hours);
    const dashed = ['browser-use-cloud', 'steel', 'solari', 'scrapfly-cloud-browser'].includes(row.provider_id);
    const name = shortNames[row.provider_id] ?? row.name;
    let endpoint;
    if (row.prepaid_only) {
      endpoint = label(x(0) + 4, top - 11, name, 'start', color, 600);
    } else if (browser) {
      endpoint = line(`M${right + 4} ${top}L235 ${labelY}`, color, 1.2)
        + label(239, labelY + 5, name, 'start', color, 600);
    } else {
      endpoint = dot(right, top, color, 3) + label(right, top < 28 ? top + 18 : top - 10, '$' + points.at(-1).usd, 'end', color, 600);
    }
    return mark(row, line(d, color, 2.6, dashed ? '6 4' : '') + dot(x(0), y(row.base_usd), color, 3)
      + (bend ? diamond(x(bend.hours), y(bend.usd), color) : '') + endpoint);
  }).join('');
  const notes = series.map(({ row, color, end }) => ({
    color, name: row.name, plan: row.plan + (row.billing_period === 'annual' ? ' · billed annually' : '')
      + (row.alternative ? ' · headless' : ''), amount: '$' + end.usd.toFixed(2) + (row.prepaid_only ? ' at ≈' : ' at ') + Number(end.hours.toFixed(2)) + ' h',
  }));
  return { title, subtitle: browser ? null : rows[0].plan + ' · ' + rows[0].configuration,
    notes: browser ? notes : [], svg: svg(w, h, title, data.summary + ' Diamonds mark the end of included usage.', axis + marks, browser ? 15.5 : 14.5) };
}

function scatter(data, rows, narrow) {
  const w = narrow ? 310 : 730, h = Math.max(narrow ? 330 : 370, rows.length * 36 + 80);
  const domain = field => [0, Math.max(1, Math.ceil(Math.max(...rows.map(row => row[field])) / 1000))];
  const x = scaleLinear().domain(domain(data.x_field)).range([25, w - 17]);
  const y = scaleLinear().domain(domain(data.y_field)).range([h - 50, 35]);
  const axis = axes(x, y, x.ticks(4), y.ticks(Math.min(7, y.domain()[1])), '') + label(0, 15, '90th percentile (s)', 'start', muted)
    + label(w / 2, h - 4, 'Median (s)', 'middle', muted);
  const points = rows.map(row => ({ row, x: x(row.total_ms_p50 / 1000), y: y(row.total_ms_p90 / 1000) }));
  const occupied = points.map(p => ({ x: p.x, y: p.y, radius: 7 }));
  const labels = [...points].sort((a, b) => a.y - b.y).map(p => {
    const radius = p.row.name.length * (narrow ? 4.2 : 4.9);
    // Try the closest free space first, then fan out around dense clusters.
    const clamp = x => Math.max(30 + radius, Math.min(w - radius - 3, x));
    const centers = [p.x, p.x - radius - 28, p.x + radius + 28].map(clamp);
    for (let offset = 23; offset < h; offset += 23) {
      for (const cx of centers) for (const cy of [p.y - offset, p.y + offset]) {
        if (cy < 27 || cy > h - 55) continue;
        if (occupied.some(b => Math.abs(cx - b.x) < radius + b.radius && Math.abs(cy - b.y) < 21)) continue;
        occupied.push({ x: cx, y: cy, radius });
        const tipX = cx + (p.x - cx) * 9 / offset;
        return line(`M${p.x} ${p.y}L${tipX} ${cy + Math.sign(p.y - cy) * 9}`, muted, 1.2)
          + label(cx, cy + 5, p.row.name, 'middle', ink, 600);
      }
    }
    return label(clamp(p.x), p.y - 12, p.row.name, 'middle', ink, 600);
  }).join('');
  const dots = points.map(p => mark(p.row, dot(p.x, p.y, 'white', 5.5, green))).join('');
  return svg(w, h, data.title, data.summary + ' Median on the horizontal axis and 90th percentile on the vertical axis.', axis + labels + dots, narrow ? 14 : 16);
}

export function comparisonCharts(data) {
  const rows = data.rows.filter(row => !row.exclusion_reason);
  if (!rows.length) return [];
  if (data.id === 'browser-monthly') {
    return ['No fixed fee or $5 minimum', 'Bundled or prepaid plans'].flatMap((title, i) => {
      const group = rows.filter(row => (row.base_usd > 5) === Boolean(i));
      return group.length ? [costPanel(data, title, group, true)] : [];
    });
  }
  if (data.id === 'sandbox-monthly') return rows.map(row => costPanel(data, row.name, [row], false));
  const render = data.workflow === 'browser' ? scatter : data.id === 'web-data' ? searchPlot : memoryPlot;
  return [{ svg: render(data, rows, false), mobile: render(data, rows, true) }];
}
