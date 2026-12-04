import server from '../../../server.json';

export function GET() {
  return new Response(JSON.stringify(server, null, 2) + '\n', {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
