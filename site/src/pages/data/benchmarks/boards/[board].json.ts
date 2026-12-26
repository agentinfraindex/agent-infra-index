import { loadSnapshots } from '../../../../lib/benchmark-snapshots.mjs';
import { categoryResultsBoards } from '../../../../lib/category-results.mjs';
export function getStaticPaths() {
  return categoryResultsBoards(loadSnapshots()).map(board => ({ params: { board: board.slug }, props: { board } }));
}
export function GET({ props }: ReturnType<typeof getStaticPaths>[number]) {
  return new Response(JSON.stringify(props.board.data, null, 2) + '\n', { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
