import data from '../src/data/mcp.generated.json';
import { mcpResponse } from '../src/lib/mcp.mjs';
export function onRequest({request, next}) {
  if (new URL(request.url).pathname !== '/mcp') return next();
  return mcpResponse(request, data);
}
