import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { withOutboundUtm, addOutboundUtmToHtml } from '../../site/src/lib/outbound-utm.mjs';
import { installLinks } from '../../site/src/lib/mcp-discovery.mjs';
import { execFileSync } from 'node:child_process';

test('withOutboundUtm adds utm_source to outbound http(s) links and keeps query and hash', () => {
  assert.equal(withOutboundUtm('https://e2b.dev'), 'https://e2b.dev?utm_source=agentinfraindex');
  assert.equal(withOutboundUtm('https://e2b.dev/docs'), 'https://e2b.dev/docs?utm_source=agentinfraindex');
  assert.equal(withOutboundUtm('http://example.com/pricing'), 'http://example.com/pricing?utm_source=agentinfraindex');
  assert.equal(withOutboundUtm('https://developers.google.com/x?hl=en'), 'https://developers.google.com/x?hl=en&utm_source=agentinfraindex');
  assert.equal(withOutboundUtm('https://example.com/docs?a=1&b=two%20words#install'), 'https://example.com/docs?a=1&b=two%20words&utm_source=agentinfraindex#install');
  assert.equal(withOutboundUtm('https://example.com/docs#install'), 'https://example.com/docs?utm_source=agentinfraindex#install');
  assert.equal(withOutboundUtm('https://github.com/e2b-dev/e2b'), 'https://github.com/e2b-dev/e2b?utm_source=agentinfraindex');
  assert.equal(withOutboundUtm('https://x.com/e2b'), 'https://x.com/e2b?utm_source=agentinfraindex');
});

test('withOutboundUtm leaves links that already carry utm_source unchanged', () => {
  for (const url of [
    'https://agentinfraweekly.beehiiv.com/subscribe?utm_source=site&utm_medium=footer&utm_campaign=footer',
    'https://agentinfraweekly.beehiiv.com/subscribe?utm_source=free-tier&utm_campaign=free-tier',
    'https://example.com/?utm_source=other',
    'https://example.com/?UTM_SOURCE=other',
  ]) assert.equal(withOutboundUtm(url), url);
});

test('withOutboundUtm leaves internal, own-account, relative and non-http links unchanged', () => {
  for (const url of [
    'https://agentinfraindex.com/p/e2b/',
    'https://agentinfraindex.com/p/e2b/results/?utm_source=badge&utm_medium=embed',
    'https://docs.agentinfraindex.com/x',
    'https://github.com/agentinfraindex/sandbox-escape-tests',
    'https://github.com/agentinfraindex/wag-verifier-kit/blob/main/README.md',
    'https://x.com/agentinfraindex',
    'https://twitter.com/agentinfraindex',
    'https://agentinfraweekly.beehiiv.com',
    'https://agentinfraweekly.beehiiv.com/subscribe?utm_campaign=benchmarks',
    'https://agentinfraweekly.beehiiv.com/p/we-timed-8-agent-infrastructure-providers-here-s-the-first-baseline',
    'https://www.beehiiv.com/privacy',
    'https://www.x.com/AgentInfraIndex',
    '/p/e2b/',
    '#agent-instructions',
    'mailto:hello@example.com',
    'ftp://example.com/file',
    'javascript:alert(1)',
    'https://',
    '',
  ]) assert.equal(withOutboundUtm(url), url);
  assert.equal(withOutboundUtm(undefined), undefined);
});

test('addOutboundUtmToHtml rewrites only anchor hrefs and escapes ampersands', () => {
  const html = '<link href="https://example.com/style.css"><a class="x" href="https://vendor.example/pricing" rel="nofollow">Pricing</a>'
    + '<a href="https://vendor.example/docs?a=1&amp;b=2">Docs</a><a href="https://agentinfraweekly.beehiiv.com/subscribe?utm_source=site">Subscribe</a>'
    + '<a href="/pricing/">Pricing hub</a><img src="https://vendor.example/logo.png">';
  const { html: out, changed } = addOutboundUtmToHtml(html);
  assert.equal(changed, 2);
  assert.ok(out.includes('<link href="https://example.com/style.css">'));
  assert.ok(out.includes('<a class="x" href="https://vendor.example/pricing?utm_source=agentinfraindex" rel="nofollow">Pricing</a>'));
  assert.ok(out.includes('href="https://vendor.example/docs?a=1&amp;b=2&amp;utm_source=agentinfraindex"'));
  assert.ok(out.includes('href="https://agentinfraweekly.beehiiv.com/subscribe?utm_source=site"'));
  assert.ok(out.includes('<img src="https://vendor.example/logo.png">'));
  assert.ok(out.includes('<a href="/pricing/">Pricing hub</a>'));
  assert.equal(addOutboundUtmToHtml(out).changed, 0);
});


const dist = fileURLToPath(new URL('../../site/dist/', import.meta.url));
const built = fs.existsSync(path.join(dist, 'index.html'));

test('built HTML pages tag outbound vendor links and keep other outputs clean', { skip: !built && 'site/dist not built' }, () => {
  const pages = ['p/e2b/index.html', 'p/skyvern/index.html', 'p/e2b/pricing/index.html', 'p/e2b/alternatives/index.html', 'pricing/index.html', 'c/sandboxes/index.html'];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(dist, page), 'utf8');
    const links = [...html.matchAll(/<a\b[^>]*?href="(https?:\/\/[^"]*)"/g)].map(m => m[1].replace(/&amp;/g, '&'));
    const outbound = links.filter(href => {
      // Client installation URLs must match the payloads in the setup guide byte for byte.
      if (installLinks.some(link => link.href === href)) return false;
      const url = new URL(href);
      const host = url.hostname.replace(/^www\./, '');
      return !(host === 'agentinfraindex.com' || host.endsWith('.agentinfraindex.com'))
        && !(['github.com', 'x.com', 'twitter.com'].includes(host) && url.pathname.split('/')[1] === 'agentinfraindex')
        && !(host === 'beehiiv.com' || host.endsWith('.beehiiv.com'));
    });
    assert.ok(outbound.length > 0, page);
    for (const href of outbound) assert.ok(new URL(href).searchParams.has('utm_source'), `${page}: ${href}`);
    assert.ok(outbound.some(href => new URL(href).searchParams.get('utm_source') === 'agentinfraindex'), page);
    for (const href of links.filter(h => h.includes('beehiiv.com'))) assert.ok(!href.includes('utm_source=agentinfraindex'), href);
    assert.equal(addOutboundUtmToHtml(html).changed, 0, `${page}: already applied`);
  }
  const clean = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(md|json|xml|txt|csv|svg)$/.test(entry.name)) clean.push(full);
    }
  };
  walk(dist);
  assert.ok(clean.length > 100);
  for (const file of clean) assert.ok(!fs.readFileSync(file, 'utf8').includes('utm_source=agentinfraindex'), path.relative(dist, file));
  const generated = fileURLToPath(new URL('../../site/src/data/markdown.generated.json', import.meta.url));
  if (fs.existsSync(generated)) assert.ok(!fs.readFileSync(generated, 'utf8').includes('utm_source=agentinfraindex'), 'markdown bundle');
});

test('HTML fragments rendered at request time tag their official source links', () => {
  for (const file of ['../../site/src/lib/solution-presentation.mjs', '../../site/src/lib/decisions.mjs']) {
    const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
    const links = [...source.matchAll(/<a\b[^>]*href="\$\{escape\(([^}]+)\)/g)].map(m => m[1]);
    assert.ok(links.length > 0, file);
    for (const expression of links) assert.match(expression, /^withOutboundUtm\(/, `${file}: ${expression}`);
  }
});

test('Markdown export removes the outbound tag and keeps other parameters', () => {
  const script = 'import sys; sys.path.insert(0, "scripts"); import importlib.util; spec = importlib.util.spec_from_file_location("em", "scripts/export-markdown.py"); em = importlib.util.module_from_spec(spec); spec.loader.exec_module(em)\n' +
    'cases = ["https://a.com/?utm_source=agentinfraindex", "https://a.com/x?utm_source=agentinfraindex#f", "https://a.com/?a=1&utm_source=agentinfraindex", "https://a.com/?utm_source=agentinfraindex&b=2", "https://a.com/?utm_source=badge", "https://a.com/p?x=1"]\n' +
    'print("\\n".join(em.strip_outbound_utm(c) for c in cases))';
  const out = execFileSync('python3', ['-c', script], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(out, ['https://a.com/', 'https://a.com/x#f', 'https://a.com/?a=1', 'https://a.com/?b=2', 'https://a.com/?utm_source=badge', 'https://a.com/p?x=1']);
});
