import { readDiscovery } from '../../../lib/discovery.mjs';
export function GET() {
  return Response.json({ schema_version: 1, observation: readDiscovery() });
}
