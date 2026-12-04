import { readDiscovery } from '../lib/discovery.mjs';
import { readDiscoveryWeeks } from '../lib/discovery-archive.mjs';
import changes from '../data/changes.json';
import { all } from '../lib/data';
import { loadSnapshots } from '../lib/benchmark-snapshots.mjs';
import { atomFeed, feedEntries } from '../lib/feed.mjs';

export function GET() {
  return new Response(atomFeed(feedEntries(loadSnapshots(), changes, all, { releases: readDiscovery().releases, discoveryWeeks: readDiscoveryWeeks() })), {
    headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' },
  });
}
