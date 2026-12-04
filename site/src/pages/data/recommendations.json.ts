import { listed } from '../../lib/data';
import { loadSnapshots } from '../../lib/benchmark-snapshots.mjs';
import { decisionDataset } from '../../lib/decision-data.mjs';

export function GET() {
  return Response.json({ schema_version: 1, jobs: decisionDataset(listed, loadSnapshots()) });
}
