import { listed } from '../../lib/data';
import { browserAgentBlocksDataset } from '../../lib/browser-agent-blocks.mjs';
export function GET() {
  return Response.json(browserAgentBlocksDataset(listed));
}
