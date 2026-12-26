import { listed } from '../../lib/data';
import { sandboxSecretsDataset } from '../../lib/sandbox-secrets';
export function GET() {
  return Response.json(sandboxSecretsDataset(listed));
}
