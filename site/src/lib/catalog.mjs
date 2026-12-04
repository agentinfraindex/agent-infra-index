// Validate public taxonomy and provider category memberships.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateCategories,validateRegistry,categoryRedirects } from '../../../scripts/lib/coverage.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url));
export function publicCatalog(providers,taxonomy,registry) {
  validateCategories(taxonomy);validateRegistry(registry,providers,taxonomy);
  const categories=Object.fromEntries(taxonomy.categories.map(c=>[c.id,{title:c.title,short:c.short,blurb:c.blurb,archived:c.state==='archived'}]));
  const activeCategories=Object.fromEntries(Object.entries(categories).filter(([,c])=>!c.archived));
  const entries=providers.map(p=>{const r=registry.providers.find(r=>r.provider_id===p.id);return {...p,coverage:{categories:r.categories,source_refresh_days:r.source_refresh_days,archived:r.state==='archived',archive:r.state==='archived'?{url:r.archive.url,recorded_at:r.archive.recorded_at,replacement_provider_id:r.archive.replacement_provider_id??null}:null}};});
  return {categories,activeCategories,providers:entries,redirects:categoryRedirects(taxonomy)};
}
export function readCatalog(providers) {
  const read=file=>JSON.parse(fs.readFileSync(root+file,'utf8'));
  return publicCatalog(providers,read('data/coverage/categories.json'),read('data/coverage/registry.json'));
}
export function hasAlternatives(provider, listed) {
  return listed.some(other => other.id !== provider.id && !other.coverage?.archived &&
    (other.coverage?.categories ?? [other.category]).some(id => (provider.coverage?.categories ?? [provider.category]).includes(id)));
}
export function relatedLink(provider, listed) {
  return hasAlternatives(provider, listed)
    ? { href: `/p/${provider.id}/alternatives/`, label: 'See alternatives' }
    : { href: `/c/${provider.category}/`, label: 'Browse this category' };
}
