import sharp from '../../../lib/image-input-guard.mjs';
import { loadSnapshots } from '../../../lib/benchmark-snapshots.mjs';
import { benchmarkReuse, chartWidth, chartHeight } from '../../../lib/benchmark-reuse.mjs';
import { batchTiming } from '../../../lib/batch-timing.mjs';
import { providerResultsPages } from '../../../lib/provider-results.mjs';
import { categoryResultsBoards } from '../../../lib/category-results.mjs';

export function getStaticPaths() {
  const snapshots = loadSnapshots();
  const weekly = [...new Set(snapshots.map(s => s.week))].map(week => {
    // Each week and provider below comes from the same snapshots used to build its card.
    const reuse = benchmarkReuse(week, snapshots)!;
    return { params: { chart: reuse.chartUrl.split('/').at(-1)!.slice(0, -4) }, props: { svg: reuse.card!.svg } };
  });
  const timings = snapshots.flatMap(snapshot => {
    const chart = batchTiming(snapshot);
    return chart.svg ? [{ params: { chart: chart.filename }, props: { svg: chart.downloadSvg, timing: true } }] : [];
  });
  const providers = providerResultsPages(snapshots).map(page => ({
    params: { chart: page.chartUrl.split('/').at(-1)!.slice(0, -4) }, props: { svg: page.card!.svg },
  }));
  const boards = categoryResultsBoards(snapshots).flatMap(board => [board.chartUrl, board.embedChartUrl].map(url => ({
    params: { chart: url.split('/').at(-1)!.slice(0, -4) }, props: { svg: board.svg },
  })));
  return [...weekly, ...timings, ...providers, ...boards];
}

export async function GET({ props }: { props: { svg: string; timing?: boolean } }) {
  // Preserve the existing card artwork and limits; pad instead of cropping.
  const source = sharp(Buffer.from(props.svg), { density: props.timing ? 216 : 72 });
  if (!props.timing) source.resize(chartWidth, chartHeight, { fit: 'contain', background: '#faf9f6' });
  const png = await source.png().toBuffer();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
