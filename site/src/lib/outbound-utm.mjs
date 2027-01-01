// Adds utm_source=agentinfraindex to outbound third-party links in rendered HTML.
// Canonical URLs in data files, Markdown, JSON and MCP output stay unchanged.

export const UTM_SOURCE = 'agentinfraindex';

const OWN_HOST = 'agentinfraindex.com';
// The site's own newsletter is hosted on Beehiiv; its links keep their own attribution.
const OWN_NEWSLETTER_HOST = 'beehiiv.com';
const OWN_ACCOUNTS = new Map([
  ['github.com', 'agentinfraindex'],
  ['x.com', 'agentinfraindex'],
  ['twitter.com', 'agentinfraindex'],
]);

const bare = host => host.toLowerCase().replace(/^www\./, '');

// Returns the URL with utm_source added, or the input unchanged when the link
// is not an outbound third-party http(s) URL or already names a utm_source.
export function withOutboundUtm(href) {
  if (typeof href !== 'string' || !/^https?:\/\//i.test(href.trim())) return href;
  let url;
  try { url = new URL(href.trim()); } catch { return href; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return href;
  const host = bare(url.hostname);
  if (host === OWN_HOST || host.endsWith('.' + OWN_HOST)) return href;
  if (host === OWN_NEWSLETTER_HOST || host.endsWith('.' + OWN_NEWSLETTER_HOST)) return href;
  const account = OWN_ACCOUNTS.get(host);
  if (account && url.pathname.split('/')[1]?.toLowerCase() === account) return href;
  if ([...url.searchParams.keys()].some(key => key.toLowerCase() === 'utm_source')) return href;
  // Append to the original text so the vendor URL keeps its exact spelling.
  const hashAt = href.indexOf('#');
  const base = hashAt === -1 ? href : href.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : href.slice(hashAt);
  const queryAt = base.indexOf('?');
  let next;
  if (queryAt === -1) next = `${base}?utm_source=${UTM_SOURCE}`;
  else if (queryAt === base.length - 1) next = `${base}utm_source=${UTM_SOURCE}`;
  else next = `${base}&utm_source=${UTM_SOURCE}`;
  return next + hash;
}

const decode = value => value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const encode = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// Rewrites href attributes of <a> elements only. Other elements, text and
// scripts are left as they are.
export function addOutboundUtmToHtml(html) {
  let changed = 0;
  const out = html.replace(/<a\b[^>]*>/gi, tag => tag.replace(/(\shref\s*=\s*)(?:"([^"]*)"|'([^']*)')/i, (match, prefix, dq, sq) => {
    // Preserve client installation payloads exactly as published in Markdown.
    if (/\sdata-mcp-install\b/i.test(tag)) return match;
    const raw = dq ?? sq;
    const next = withOutboundUtm(decode(raw));
    if (next === decode(raw)) return match;
    changed++;
    return dq !== undefined ? `${prefix}"${encode(next)}"` : `${prefix}'${encode(next).replace(/'/g, '&#39;')}'`;
  }));
  return { html: out, changed };
}
