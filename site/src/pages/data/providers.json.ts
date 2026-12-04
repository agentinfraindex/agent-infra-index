import { listed, ACTIVE_CATS } from '../../lib/data';
import { publicDirectory } from '../../lib/public-directory.mjs';
export function GET() {
  return Response.json(publicDirectory(listed, ACTIVE_CATS, new Date().toISOString()));
}
