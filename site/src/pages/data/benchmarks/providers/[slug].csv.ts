import { loadSnapshots } from '../../../../lib/benchmark-snapshots.mjs';
import { providerResultsPages } from '../../../../lib/provider-results.mjs';

export function getStaticPaths() {
  return providerResultsPages(loadSnapshots()).map(page => ({ params: { slug: page.slug }, props: { csv: page.summaryCsv } }));
}
export function GET({ props }) {
  return new Response(props.csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8' } });
}
