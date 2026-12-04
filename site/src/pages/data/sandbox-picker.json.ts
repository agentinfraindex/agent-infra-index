import { listed } from '../../lib/data';
import { loadSnapshots } from '../../lib/benchmark-snapshots.mjs';
import { categoryResults } from '../../lib/category-results.mjs';
import { sandboxPickerDataset } from '../../lib/sandbox-picker.mjs';

export function GET() {
  const board = categoryResults('sandboxes', loadSnapshots());
  return Response.json(sandboxPickerDataset(listed, board?.rows ?? []));
}
