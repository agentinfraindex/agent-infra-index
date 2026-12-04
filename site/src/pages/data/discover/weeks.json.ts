import { readDiscoveryWeeks } from '../../../lib/discovery-archive.mjs';
export function GET() {
  return Response.json({ schema_version: 1, weeks: readDiscoveryWeeks() });
}
