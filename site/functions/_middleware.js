import { findSolutions, parseSolutionQuery } from '../src/lib/solutions.mjs';
import { readSolutions } from '../src/lib/solution-request.mjs';
import { solutionHtml, solutionMarkdown } from '../src/lib/solution-presentation.mjs';
import { canonicalHostRedirect, createMiddleware, negotiatePage } from '../src/lib/negotiation.mjs';
import { decide, decisionHtml, decisionMarkdown, decisionSummaryHtml, readConstraints } from '../src/lib/decisions.mjs';
import { readDecisionData } from '../src/lib/recommendation-request.mjs';
import markdown from '../src/data/markdown.generated.json';
import { withOutboundUtm } from '../src/lib/outbound-utm.mjs';


const negotiate = createMiddleware(markdown);

export async function onRequest(context) {
  const redirected = canonicalHostRedirect(context.request);
  if (redirected) return redirected;
  return tagOutboundLinks(await route(context));
}

// Task search and task pages insert source links at request time. Tag outbound
// links in HTML responses only; Markdown responses stay unchanged.
function tagOutboundLinks(response) {
  if (!response.headers.get('Content-Type')?.toLowerCase().includes('text/html')) return response;
  return new HTMLRewriter().on('a[href]', {
    element(element) {
      const href = element.getAttribute('href');
      const next = withOutboundUtm(href);
      if (next !== href) element.setAttribute('href', next);
    },
  }).transform(response);
}

async function route(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const wellKnownSearch = path === '/.well-known/search';
  if (wellKnownSearch || /^\/find(?:\/|\/index\.(?:html|md))?$/.test(path) && ['GET','HEAD'].includes(request.method)) {
    if (wellKnownSearch && !['GET', 'HEAD'].includes(request.method)) {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' } });
    }
    if (wellKnownSearch && !url.search) {
      return new Response(request.method === 'HEAD' ? null :
        '# Agent Infra Index task search\n\nSend a GET request with a q parameter, or use [task search](https://agentinfraindex.com/find/).\n',
        { headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    const input = request.url.length <= 1600 ? parseSolutionQuery(url.searchParams) : null;
    if (!input) return new Response('Invalid search requirements.', {status:400,headers:{'Cache-Control':'no-store'}});
    try {
      const answer = findSolutions(await readSolutions(env.ASSETS,request),input.query,input.filters);
      const md = solutionMarkdown(answer);
      if (wellKnownSearch || path.endsWith('.md')) return new Response(request.method==='HEAD'?null:md,{headers:{'Content-Type':'text/markdown; charset=utf-8','Cache-Control':'no-store'}});
      const page = await env.ASSETS.fetch(new URL('/find/',request.url));
      if (!page.ok) throw new Error('Search page unavailable');
      let rewriter = new HTMLRewriter().on('input[name="q"]',{
        element(element) {element.setAttribute('value',input.query);},
      });
      for (const [key,value] of Object.entries(answer.requirements)) rewriter = rewriter.on(`select[name="${key}"] option`,{
        element(element) { if(element.getAttribute('value')===value) element.setAttribute('selected',''); else element.removeAttribute('selected'); },
      });
      const rewritten = request.method==='HEAD' ? page : rewriter.on('#solution-results',{
        element(element) {element.setInnerContent(solutionHtml(answer),{html:true});},
      }).transform(page);
      const headers = new Headers(rewritten.headers);
      headers.delete('Content-Length'); headers.delete('Content-Encoding'); headers.set('Cache-Control','no-store');
      return negotiatePage(request,new Response(rewritten.body,{status:rewritten.status,headers}),md);
    } catch {return new Response('Search evidence is temporarily unavailable. Browse /jobs/ or /sandboxes/picker/.',{status:503,headers:{'Cache-Control':'no-store'}});}
  }
  const match = /^\/jobs\/([a-z0-9-]+)(?:\/index\.(html|md)|\/?)$/.exec(path);
  if (!match || !['GET', 'HEAD'].includes(request.method)) return negotiate(context);

  try {
    const jobs = await readDecisionData(env.ASSETS, request);
    const job = jobs.find(item => item.id === match[1]);
    if (!job) return negotiate(context);
    const filters = readConstraints(url.searchParams);
    if (!filters || request.url.length > 1024) {
      return new Response(request.method === 'HEAD' ? null : 'Invalid recommendation filters.', {
        status: 400, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    const decision = decide(job, filters);
    if (match[2] === 'md') {
      return new Response(request.method === 'HEAD' ? null : decisionMarkdown(decision), {
        headers: { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      });
    }

    const response = await env.ASSETS.fetch(new URL(job.url, request.url));
    if (!response.ok) throw new Error('Task page unavailable');
    const rewritten = request.method === 'HEAD' ? response :
      new HTMLRewriter().on('#job-options', {
        element(element) { element.setInnerContent(decisionHtml(decision), { html: true }); },
      }).on('#job-summary', {
        element(element) { element.setInnerContent(decisionSummaryHtml(decision), { html: true }); },
      }).on('select[data-job-filter] option', {
        element(element) {
          const key = element.getAttribute('data-filter');
          if (element.getAttribute('value') === decision.constraints[key]) element.setAttribute('selected', '');
          else element.removeAttribute('selected');
        },
      }).on('#job-api', {
        element(element) {
          const query = new URLSearchParams({ task: job.id, ...filters });
          element.setAttribute('href', '/api/recommendations?' + query);
        },
      }).transform(response);
    const headers = new Headers(rewritten.headers);
    headers.delete('Content-Length');
    headers.delete('Content-Encoding');
    return negotiatePage(request, new Response(rewritten.body, { status: rewritten.status, headers }), decisionMarkdown(decision));
  } catch {
    return new Response(request.method === 'HEAD' ? null : 'Task evidence is temporarily unavailable.', {
      status: 503, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}
