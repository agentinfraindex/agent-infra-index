import { listed, ACTIVE_CATS } from '../../lib/data';
import { loadSnapshots } from '../../lib/benchmark-snapshots.mjs';
import { categoryResults } from '../../lib/category-results.mjs';
import { solutionDataset } from '../../lib/solution-data.mjs';
export function GET() {
  const snapshots = loadSnapshots();
  return Response.json(solutionDataset(listed,ACTIVE_CATS,snapshots,Object.fromEntries(['browsers','sandboxes'].map(id => [id,categoryResults(id,snapshots)]))));
}
