import providers from "../data/providers.json";
import { validateProviders, providerClaims } from "./claims.mjs";
import { readCatalog } from "./catalog.mjs";
const queue = { items: [] };
validateProviders(providers);
const catalog = readCatalog(providers);
export const CATS: Record<string, {title: string; short: string; blurb: string; archived: boolean}> = catalog.categories;
export const ACTIVE_CATS = catalog.activeCategories;
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
export const all = catalog.providers.map((p) => {
  const sourceCheck = null;
  return { ...p, slug: p.id, sourceCheck, freshness: providerClaims(p, queue), openSourceReviews: queue.items.filter(item => item.provider_id === p.id && item.status === 'open' && ['source_change', 'source_unavailable'].includes(item.kind)).map(({url,last_seen}) => ({url,last_seen})) };
});

export const listed = all.filter(p => !p.coverage.archived);
