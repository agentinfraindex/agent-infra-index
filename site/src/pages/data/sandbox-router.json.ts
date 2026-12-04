import { listed } from '../../lib/data';
import { loadSnapshots } from '../../lib/benchmark-snapshots.mjs';
import { categoryResults } from '../../lib/category-results.mjs';
import { sandboxRouterDataset } from '../../lib/sandbox-router.mjs';

export function GET() {
  const board = categoryResults('sandboxes', loadSnapshots());
  return Response.json(sandboxRouterDataset(listed, board?.rows ?? []));
}
