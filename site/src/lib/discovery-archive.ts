import fs from 'node:fs';
import { repositoryRoot } from './repository-root.mjs';
import type { DateInput } from './types';
import type { DiscoveryRelease, DiscoveryWeekSummary } from './types/feed';

interface DiscoverySource {
  category: string;
  label: string;
  guide?: string;
  provider?: string;
}

interface Attention {
  name: string;
  url: string;
  since: string;
  through: string;
  gained: number;
}

interface Discussion {
  name?: string;
  title: string;
  url: string;
  published_at: string;
  score: number;
}

interface Observation {
  collected_at: string;
  releases: (DiscoveryRelease & { collected_at: string })[];
  attention: Attention[];
  discussions: Discussion[];
  unavailable: string[];
}

interface PublishedObservation {
  schema_version: 1;
  verified_at: string;
  observation: Observation;
}

type Archived<T> = T & {
  identity: string;
  observation_at: string;
  research_links: ReturnType<typeof researchLinks>;
};

type Section = 'releases' | 'attention' | 'discussions';
type ArchivePage = Pick<DiscoveryWeekSummary, 'week' | 'url'> & {
  updated?: string;
  start: string;
  observations: (Pick<Observation, 'collected_at' | 'unavailable'> & { verified_at: string })[];
} & { [K in Section]: Archived<Observation[K][number]>[] };

// Explicit editorial taxonomy, not inferred product capabilities or a ranking.
export const discoverySources: Record<string, DiscoverySource> = {
  'Playwright': { category: 'browser', label: 'Browsers', guide: 'managed-playwright' },
  'Browserbase': { category: 'browser', label: 'Browsers', guide: 'managed-playwright', provider: 'browserbase' },
  'E2B': { category: 'sandboxes', label: 'Sandboxes', guide: 'short-python-sandbox', provider: 'e2b' },
  'Daytona': { category: 'sandboxes', label: 'Sandboxes', guide: 'short-python-sandbox', provider: 'daytona' },
  'Cloudflare Sandbox': { category: 'sandboxes', label: 'Sandboxes', guide: 'short-python-sandbox', provider: 'cloudflare-sandbox' },
  'Mem0 open source': { category: 'memory', label: 'Agent memory', guide: 'persistent-agent-memory', provider: 'mem0' },
  'Hindsight open source': { category: 'memory', label: 'Agent memory', guide: 'persistent-agent-memory', provider: 'hindsight' },
  'Letta open source': { category: 'memory', label: 'Agent memory', guide: 'persistent-agent-memory', provider: 'letta' },
  'GitHub Copilot': { category: 'developer-tools', label: 'Developer tools' },
  'Cloudflare AI Gateway': { category: 'model-routing', label: 'Model routing' },
};
export const archiveLimits = 'Weeks use the UTC collection date, not the release date. Releases are deduplicated by source URL within each week; their original source and observation dates remain below. Coverage is a small saved source set, not the whole market. GitHub stars and Hacker News points measure observed attention, not quality, adoption or a recommendation.';
const text = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 4000;
const instant = (value: unknown) => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const day = (value: unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const sourceUrl = (value: string) => {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; }
};
const utcDay = (value: string) => new Date(value).toISOString().slice(0, 10);
function researchLinks(name?: string) {
  const source = discoverySources[name!];
  return [
    ...(source?.provider ? [{ label: 'Provider evidence', url: `/p/${source.provider}/` }, { label: 'Provider pricing', url: `/p/${source.provider}/pricing/` }] : []),
    ...(source?.guide ? [{ label: 'Related task guide', url: `/jobs/${source.guide}/` }] : []),
  ];
}
export function isoWeek(value: DateInput) {
  const date = new Date(value);
  if (!Number.isFinite(+date)) throw new Error('Invalid observation date');
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const week = Math.ceil((((+d - Date.UTC(year, 0, 1)) / 86400000) + 1) / 7);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

// Reject inconsistent/future evidence as a whole; never quietly publish part of it.
export function validatePublishedObservation(input: unknown, now = new Date()): PublishedObservation {
  const record = input as PublishedObservation;
  const o = record?.observation;
  const valid = record?.schema_version === 1 && instant(record.verified_at) && Date.parse(record.verified_at) <= +now
    && instant(o?.collected_at) && Date.parse(o.collected_at) <= Date.parse(record.verified_at)
    && (['releases', 'attention', 'discussions', 'unavailable'] as const).every(key => Array.isArray(o[key]) && o[key].length <= 100);
  if (!valid) throw new Error('Invalid published Discovery observation');
  for (const r of o.releases) {
    if (!text(r.id) || !Object.hasOwn(discoverySources, r.name) || !sourceUrl(r.url) || !text(r.headline ?? r.tag)
        || !text(r.audience) || !instant(r.published_at) || !instant(r.collected_at)
        || Date.parse(r.published_at) > Date.parse(r.collected_at) || Date.parse(r.collected_at) > Date.parse(o.collected_at)
        || (r.review && (!day(r.review.reviewed_at) || r.review.reviewed_at > utcDay(record.verified_at)
          || r.review.reviewed_at < utcDay(r.published_at) || !(['change', 'audience', 'impact'] as const).every(key => text(r.review![key]))))) {
      throw new Error('Invalid published Discovery release');
    }
  }
  for (const a of o.attention) {
    if (!Object.hasOwn(discoverySources, a.name) || !sourceUrl(a.url) || !day(a.since) || !day(a.through)
        || a.since >= a.through || a.through > utcDay(o.collected_at) || !Number.isSafeInteger(a.gained) || a.gained <= 0) {
      throw new Error('Invalid published Discovery attention');
    }
  }
  for (const d of o.discussions) {
    if (!text(d.title) || !sourceUrl(d.url) || !instant(d.published_at) || Date.parse(d.published_at) > Date.parse(o.collected_at)
        || !Number.isSafeInteger(d.score) || d.score < 0) throw new Error('Invalid published Discovery discussion');
  }
  if (!o.unavailable.every(text)) throw new Error('Invalid published Discovery source status');
  return record;
}

export function discoveryWeeks(records: readonly unknown[], now = new Date()) {
  const weeks = new Map<string, ArchivePage>();
  for (const record of [...records].map(r => validatePublishedObservation(r, now)).sort((a, b) => a.verified_at.localeCompare(b.verified_at))) {
    const o = record.observation;
    if (![o.releases, o.attention, o.discussions].some(items => items.length)) continue;
    const week = isoWeek(o.collected_at);
    if (!weeks.has(week)) {
      const start = new Date(o.collected_at);
      start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
      weeks.set(week, { week, start: start.toISOString().slice(0, 10), url: `/discover/weeks/${week}/`, observations: [], releases: [], attention: [], discussions: [] });
    }
    const page = weeks.get(week)!;
    page.observations.push({ collected_at: o.collected_at, verified_at: record.verified_at, unavailable: o.unavailable });
    page.updated = record.verified_at;
    for (const key of ['releases', 'attention', 'discussions'] as const) {
      for (const item of o[key]) {
        // Releases retain the first published copy; later observations do not rewrite it.
        const identity = key === 'attention' ? `${item.url}|${(item as Attention).since}|${(item as Attention).through}`
          : key === 'discussions' ? `${item.url}|${o.collected_at}` : item.url;
        if (!page[key].some(entry => entry.identity === identity)) {
          (page[key] as Archived<typeof item>[]).push({
            ...item, identity, observation_at: o.collected_at, research_links: researchLinks(item.name),
          });
        }
      }
    }
  }
  return [...weeks.values()].sort((a, b) => b.week.localeCompare(a.week)).map((page, index, pages) => {
    const groups = [...new Set([...page.releases, ...page.attention].map(r => discoverySources[r.name].label))].sort();
    const scope = groups.length ? ` in ${groups.join(', ')}` : '';
    // Every nonempty week receives its update time after the first observation.
    return { ...page as Required<ArchivePage>, summary: `${page.releases.length} official releases and changes tracked${scope}, week of ${page.start} (UTC).`,
      limits: archiveLimits, previous: pages[index + 1]?.url ?? null, next: pages[index - 1]?.url ?? null,
      groups: groups.map(label => ({ label,
        releases: page.releases.filter(r => discoverySources[r.name].label === label).sort((a, b) => b.published_at.localeCompare(a.published_at) || a.url.localeCompare(b.url)),
        attention: page.attention.filter(r => discoverySources[r.name].label === label).sort((a, b) => a.name.localeCompare(b.name)),
      })),
    };
  });
}

export function readDiscoveryWeeks(now = new Date()) {
  const dir = new URL('data/discovery/published/', repositoryRoot);
  const records: unknown[] = fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name.endsWith('.json'))
    .map(name => JSON.parse(fs.readFileSync(new URL(name, dir), 'utf8'))) : [];
  return discoveryWeeks(records, now);
}
