import { readDiscoveryWeeks } from '../../../lib/discovery-archive';
export function GET() {
  return Response.json({ schema_version: 1, weeks: readDiscoveryWeeks() });
}
