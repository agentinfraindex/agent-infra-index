import providers from "../data/providers.json";
import { validateProviders, providerClaims } from "./claims.mjs";
import { readCatalog } from "./catalog.mjs";
import type { CatalogProvider, CategoryMap, ProviderRecord, ReviewQueue } from "./types";

const queue: ReviewQueue = { items: [] };
const catalog = readCatalog(validateProviders(providers));
export const CATS: CategoryMap = catalog.categories;
export const ACTIVE_CATS: CategoryMap = catalog.activeCategories;
export const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const entries: CatalogProvider[] = catalog.providers;
export const all: ProviderRecord[] = entries.map(p => ({
  ...p,
  slug: p.id,
  sourceCheck: null,
  freshness: providerClaims(p, queue),
  openSourceReviews: queue.items
    .filter(item => item.provider_id === p.id && item.status === 'open' && ['source_change', 'source_unavailable'].includes(item.kind))
    .map(({ url, last_seen }) => ({ url, last_seen })),
}));

export const listed = all.filter(p => !p.coverage.archived);
