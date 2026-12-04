import { listed } from '../../lib/data';
import { sharedAgentMemoryDataset } from '../../lib/shared-agent-memory.mjs';
export function GET() {
  return Response.json(sharedAgentMemoryDataset(listed));
}
