// Limit decoded bytes even when the server omits Content-Length or compresses the body.
const maxResponseBytes = 1024 * 1024;

/** @param {Response} response */
async function boundedJson(response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error('Web-data request failed');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxResponseBytes) throw new Error('Web-data response too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const queries = ['IANA example domains documentation', 'RFC 2606 reserved top level DNS names'];
const urls = ['https://www.iana.org/help/example-domains', 'https://www.rfc-editor.org/rfc/rfc2606.txt'];

function requestFor(id, track, input) {
  const search = track === 'search';
  switch (id) {
    case 'firecrawl':
      return search ? ['https://api.firecrawl.dev/v2/search', { query: input, limit: 1, sources: ['web'] }]
        : ['https://api.firecrawl.dev/v2/scrape', { url: input, formats: ['markdown'], onlyMainContent: true }];
    case 'exa':
      return search ? ['https://api.exa.ai/search', { query: input, numResults: 1, type: 'auto' }]
        : ['https://api.exa.ai/contents', { urls: [input], text: true }];
    case 'tavily':
      return search ? ['https://api.tavily.com/search', { query: input, max_results: 1, search_depth: 'basic' }]
        : ['https://api.tavily.com/extract', { urls: [input], extract_depth: 'basic' }];
    default: throw Error('Unknown web-data adapter');
  }
}

export async function webTrials(id, transport) {
  const tracks = [];
  for (const [track, inputs] of [['search', queries], ['extract', urls]]) {
    const samples = [];
    for (const input of inputs) {
      const [endpoint, body] = requestFor(id, track, input);
      const start = performance.now();
      let ok = false;
      try {
        const response = await transport(endpoint, body);
        const row = id === 'firecrawl' ? (track === 'search' ? response.data?.web?.[0] : response.data) : response.results?.[0];
        if (track === 'search') ok = /^https?:\/\//.test(row?.url ?? '');
        else {
          const source = row?.url ?? row?.metadata?.sourceURL;
          const text = row?.markdown ?? row?.text ?? row?.raw_content;
          ok = source === input && typeof text === 'string' && Boolean(text.trim());
        }
        if (id === 'firecrawl' && response.success !== true) ok = false;
      } catch { /* No vendor error bodies or retry traffic in a timing sample. */ }
      samples.push({ input, ok, latency_ms: ok ? performance.now() - start : null });
    }
    tracks.push({ track, samples, success_rate: samples.filter(s => s.ok).length / samples.length });
  }
  return tracks;
}

export function webTransport(id, key) {
  return async (url, body) => boundedJson(await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', ...(id === 'exa' ? { 'x-api-key': key } : { Authorization: 'Bearer ' + key }) },
    body: JSON.stringify(body),
  }));
}
