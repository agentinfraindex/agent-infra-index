import { workloadAuthorizationGrantsDataset } from '../../lib/workload-authorization-grants.mjs';

export function GET() {
  return Response.json(workloadAuthorizationGrantsDataset());
}
