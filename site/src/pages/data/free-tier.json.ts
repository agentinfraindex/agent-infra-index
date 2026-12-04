import { sheets } from '../../lib/free-tier';
export function GET() {
  return Response.json({ categories: sheets });
}
