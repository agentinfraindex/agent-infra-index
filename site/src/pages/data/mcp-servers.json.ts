import { listed } from '../../lib/data';
import { mcpServersDataset } from '../../lib/mcp-servers.mjs';
export function GET() {
  return Response.json(mcpServersDataset(listed));
}
