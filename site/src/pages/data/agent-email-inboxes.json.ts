import { listed } from '../../lib/data';
import { agentEmailInboxesDataset } from '../../lib/agent-email-inboxes.mjs';
export function GET() {
  return Response.json(agentEmailInboxesDataset(listed));
}
