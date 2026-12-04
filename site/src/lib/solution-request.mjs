import {
  findSolutions,
  getSetupInstructions,
  parseSolutionQuery,
} from "./solutions.mjs";
export async function readSolutions(assets, request) {
  const response = await assets.fetch(
    new URL("/data/solutions.json", request.url),
  );
  if (!response.ok) throw new Error("Solutions unavailable");
  const data = await response.json();
  if (
    data.schema_version !== 1 ||
    !Array.isArray(data.providers) ||
    !Array.isArray(data.jobs)
  )
    throw new Error("Invalid solutions data");
  return data;
}
export async function solutionResponse(
  request,
  assets,
  setup = false,
  now = new Date(),
) {
  const respond = (body, status = 200) =>
    new Response(request.method === "HEAD" ? null : JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...(status === 405 ? { Allow: "GET, HEAD" } : {}),
      },
    });
  if (!["GET", "HEAD"].includes(request.method))
    return respond({ error: "method_not_allowed" }, 405);
  if (request.url.length > 1600)
    return respond({ error: "query_too_long" }, 414);
  const params = new URL(request.url).searchParams;
  const input = setup
    ? params.size === 1 &&
      params.getAll("provider").length === 1 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(params.get("provider") ?? "") &&
      params.get("provider").length <= 64
      ? params.get("provider")
      : null
    : parseSolutionQuery(params);
  if (input === null) return respond({ error: "invalid_query" }, 400);
  try {
    const data = await readSolutions(assets, request);
    const result = setup
      ? getSetupInstructions(data, input, now)
      : findSolutions(data, input.query, input.filters, now);
    return respond(result, result.error ? 404 : 200);
  } catch {
    return respond({ error: "solutions_unavailable" }, 503);
  }
}
