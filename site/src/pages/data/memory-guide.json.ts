import { listed } from '../../lib/data';
import { memoryGuideDataset } from '../../lib/memory-guide.mjs';
export function GET() {
  return Response.json(memoryGuideDataset(listed));
}
