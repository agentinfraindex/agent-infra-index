// Temporary Pages Function only; no fixture bytes in static public output.
import fs from 'node:fs';
import path from 'node:path';
import { verifyCorpus } from './evaluate.mjs';
export const PREFIX = '/web-data-fixture/v1';
export function fixtureSource(root, expiresAt) {
  verifyCorpus(root);
  if (!Number.isSafeInteger(expiresAt)) throw Error('invalid_expiry');
  const contract = JSON.parse(fs.readFileSync(path.join(root, 'origin-contract.json')));
  // Only the extraction inputs and their owned script. No crawl graph/private pages.
  const selected = new Set(['/', '/pages/clean.html', '/pages/rendered.html', '/pages/table.html', '/assets/render.js']);
  const routes = Object.fromEntries(contract.routes.filter(r => selected.has(r.path)).map(r => [PREFIX + r.path, {
    body: fs.readFileSync(path.join(root, r.body), 'utf8').replaceAll('="/', `="${PREFIX}/`), type: r.content_type,
  }]));
  return `const routes = ${JSON.stringify(routes)};\nconst expiresAt = ${expiresAt};\nexport function onRequest({ request }) {
    const url = new URL(request.url), route = routes[url.pathname];
    const headers = { 'Cache-Control': 'private, no-store, max-age=0', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'X-Content-Type-Options': 'nosniff' };
    if (Date.now() >= expiresAt || !route || !['GET','HEAD'].includes(request.method) || url.search) return new Response('Not found', { status: 404, headers });
    headers['Content-Type'] = route.type;
    return new Response(request.method === 'HEAD' ? null : route.body, { headers });
  }\n`;
}
// Cleanup always runs after a deployment attempt, including partially successful deploys.
export async function withFixture({ prepare, deploy, verify, batch, cleanup }) {
  await prepare();
  try { await deploy(); await verify(); return await batch(); }
  finally { await cleanup(); }
}
