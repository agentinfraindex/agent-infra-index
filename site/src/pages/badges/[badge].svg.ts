import { all } from '../../lib/data';
import { loadSnapshots } from '../../lib/benchmark-snapshots.mjs';
import { resultBadge, listedBadge } from '../../lib/badges.mjs';

export function getStaticPaths() {
  const snapshots = loadSnapshots();
  return all.flatMap(provider => [listedBadge(provider.slug), resultBadge(provider.slug, snapshots)].filter(badge => badge !== null))
    .map(badge => ({ params: { badge: badge.slug }, props: { badge } }));
}

export function GET({ props }: ReturnType<typeof getStaticPaths>[number]) {
  return new Response(props.badge.svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}
