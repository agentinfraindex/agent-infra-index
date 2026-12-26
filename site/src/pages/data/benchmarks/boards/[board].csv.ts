import { loadSnapshots } from '../../../../lib/benchmark-snapshots.mjs';
import { categoryResultsBoards } from '../../../../lib/category-results.mjs';
export function getStaticPaths() {
  return categoryResultsBoards(loadSnapshots()).map(board => ({ params: { board: board.slug }, props: { board } }));
}
export function GET({ props }: ReturnType<typeof getStaticPaths>[number]) {
  return new Response(props.board.summaryCsv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
