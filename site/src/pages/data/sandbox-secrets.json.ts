import { listed } from '../../lib/data';
import { sandboxSecretsDataset } from '../../lib/sandbox-secrets.mjs';
export function GET() {
  return Response.json(sandboxSecretsDataset(listed));
}
