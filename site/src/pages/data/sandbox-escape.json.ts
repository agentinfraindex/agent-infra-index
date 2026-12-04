import { sandboxEscapeDataset } from '../../lib/sandbox-escape.mjs';
export function GET() {
  return new Response(JSON.stringify(sandboxEscapeDataset(), null, 2) + '\n', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
