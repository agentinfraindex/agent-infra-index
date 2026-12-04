import { constraints, decide } from './decisions.mjs';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export async function readDecisionData(assets, request) {
  const response = await assets.fetch(new URL('/data/recommendations.json', request.url));
  if (!response.ok) throw new Error('Recommendation data unavailable');
  const data = await response.json();
  if (data.schema_version !== 1 || !Array.isArray(data.jobs)) throw new Error('Unsupported recommendation data');
  return data.jobs;
}

export async function recommendationResponse(request, assets, now = new Date()) {
  const respond = (body, status = 200, extra = {}) => {
    const response = Response.json(body, { status, headers: { ...headers, ...extra } });
    return request.method === 'HEAD' ? new Response(null, response) : response;
  };

  if (!['GET', 'HEAD'].includes(request.method)) return respond({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' });
  if (request.url.length > 1024) return respond({ error: 'query_too_long' }, 414);
  const params = new URL(request.url).searchParams;
  const seen = new Set();
  for (const [key, value] of params) {
    if (seen.has(key) || (key === 'task' ? !/^[a-z0-9-]{1,64}$/.test(value) :
      !Object.hasOwn(constraints, key) || !constraints[key].includes(value))) {
      return respond({ error: 'invalid_query', accepted_constraints: constraints }, 400);
    }
    seen.add(key);
  }
  if (!params.has('task') && params.size) return respond({ error: 'task_required' }, 400);

  try {
    const jobs = await readDecisionData(assets, request);
    const task = params.get('task');
    if (!task) return respond({ schema_version: 1, tasks: jobs.map(({ id, title, url }) => ({ id, title, url })) });
    const job = jobs.find(item => item.id === task);
    if (!job) return respond({ error: 'unknown_task', tasks: jobs.map(item => item.id) }, 404);
    const decision = decide(job, Object.fromEntries(params), now);
    return respond({ schema_version: 1, as_of: now.toISOString(), ...decision });
  } catch {
    return respond({ error: 'recommendations_unavailable' }, 503);
  }
}
