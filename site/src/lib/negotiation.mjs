// RFC 9110 Accept selection: a specific exclusion overrides a wildcard.
export function representation(accept) {
  if (!accept?.trim()) return 'html';
  const ranges = accept.split(',').map(entry => {
    const [media, ...params] = entry.trim().toLowerCase().split(';').map(v => v.trim());
    if (!/^(?:[a-z0-9!#$&^_.+-]+|\*)\/(?:[a-z0-9!#$&^_.+-]+|\*)$/.test(media)) return null;
    const [type, subtype] = media.split('/');
    if (type === '*' && subtype !== '*') return null;
    let q = 1;
    for (const param of params) {
      const pair = param.split('=').map(v => v.trim());
      if (pair[0] === 'q') q = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(pair[1] ?? '') ? Number(pair[1]) : 0;
      // We serve UTF-8, unparameterized Markdown/HTML only.
      else if (pair[0] === 'charset' && pair[1]?.replaceAll('"','') !== 'utf-8') return null;
      else if (pair[0] !== 'charset') return null;
    }
    return { type, subtype, q, specificity: type === '*' ? 0 : subtype === '*' ? 1 : 2 };
  }).filter(Boolean);
  const score = subtype => ranges.filter(r => (r.type === '*' || r.type === 'text') && (r.subtype === '*' || r.subtype === subtype))
    .sort((a,b) => b.specificity-a.specificity || b.q-a.q)[0];
  const html = score('html'), md = score('markdown');
  if (!(html?.q > 0) && !(md?.q > 0)) return null;
  if ((md?.q ?? 0) > (html?.q ?? 0)) return 'markdown';
  if ((md?.q ?? 0) < (html?.q ?? 0)) return 'html';
  return (md?.specificity ?? -1) > (html?.specificity ?? -1) ? 'markdown' : 'html';
}
export function variantHeaders(headers = new Headers()) {
  const result = new Headers(headers);
  const vary = (result.get('Vary') ?? '').split(',').map(v => v.trim()).filter(Boolean);
  if (!vary.some(v => v.toLowerCase() === 'accept' || v === '*')) vary.push('Accept');
  result.set('Vary', vary.join(', '));
  // Cloudflare does not generally key its cache on arbitrary Vary values.
  result.set('Cache-Control', 'private, no-store');
  for (const name of ['ETag','Last-Modified']) result.delete(name);
  result.set('X-Content-Type-Options','nosniff');
  return result;
}
export const missingMarkdown = '# Page not found\n\nThis address does not identify a published Agent Infra Index page.\n\n- [Agent guidance](https://agentinfraindex.com/llms.txt)\n- [Site map](https://agentinfraindex.com/sitemap.xml)\n- [Agent reference](https://agentinfraindex.com/docs/agents/)\n- [Docs](https://agentinfraindex.com/docs/)\n';
export function canonicalHostRedirect(request) {
  const url = new URL(request.url);
  if (url.hostname !== 'www.agentinfraindex.com') return null;
  url.protocol = 'https:';
  url.host = 'agentinfraindex.com';
  url.port = '';
  return Response.redirect(url.href, 308);
}

export function negotiatePage(request, response, markdown, { staticPage = false } = {}) {
  const headers = variantHeaders(response.headers);
  const selected = representation(request.headers.get('Accept'));
  if (!selected) {
    headers.delete('Content-Length'); headers.delete('Content-Encoding');
    headers.set('Content-Type','text/plain; charset=utf-8');
    return new Response(request.method === 'HEAD' ? null : 'No acceptable representation. Request text/html or text/markdown.\n', { status:406, headers });
  }
  if (selected === 'markdown') {
    headers.delete('Content-Length'); headers.delete('Content-Encoding');
    headers.set('Content-Type','text/markdown; charset=utf-8');
    headers.set('Link','</llms.txt>; rel="describedby"');
    return new Response(request.method === 'HEAD' ? null : markdown, { status:response.status, headers });
  }
  if (staticPage && response.status === 200) {
    headers.set('Cache-Control', 'private, max-age=60');
    // The final HTML may carry a request-dependent analytics opt-out marker.
    for (const header of ['Sec-GPC', 'DNT', 'User-Agent', 'X-AII-Traffic']) {
      if (!headers.get('Vary').split(',').some(value => value.trim().toLowerCase() === header.toLowerCase())) {
        headers.append('Vary', header);
      }
    }
  }
  return new Response(request.method === 'HEAD' ? null : response.body, { status:response.status, headers });
}

export function createMiddleware(markdown) {
  return async ({request, next}) => {
    const path = new URL(request.url).pathname;
    if (!['GET','HEAD'].includes(request.method) || path.startsWith('/api/')) return next();
    // The outgoing variants have no validators. Do not let an old HTML ETag
    // turn a first Markdown request into an ambiguous 304 response.
    const forwarded = new Request(request);
    forwarded.headers.delete('If-None-Match');
    forwarded.headers.delete('If-Modified-Since');
    const response = await next(forwarded);
    if (!response.headers.get('Content-Type')?.toLowerCase().includes('text/html') || ![200,404].includes(response.status)) return response;
    if (response.status === 404) return negotiatePage(request,response,missingMarkdown);
    const canonicalPath = path === '/' ? '/' : path.replace(/\/index\.html$/, '/').replace(/\/$/, '') + '/';
    const body = Object.hasOwn(markdown,canonicalPath) ? markdown[canonicalPath] : null;
    if (typeof body !== 'string') return response;
    const staticPage = !new URL(request.url).search &&
      !request.headers.has('Authorization') && !request.headers.has('Cookie') &&
      !response.headers.has('Set-Cookie');
    return negotiatePage(request,response,body,{ staticPage });
  };
}
