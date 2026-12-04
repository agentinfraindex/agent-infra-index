import { claudeAgentGuardrailsDataset } from '../../lib/claude-agent-guardrails.mjs';
export function GET() {
  return Response.json(claudeAgentGuardrailsDataset());
}
