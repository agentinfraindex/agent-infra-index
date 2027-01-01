import { monthlyExample } from "./monthly.mjs";
// Explicit public projection: never export the review queue, coverage registry,
// source snapshots, account allowances or submission records.
export const researchLimits = 'Saved research only. Claim confirmations and review deadlines are independent; recheck expired claims with the linked source. Unknown is not free or zero. Test dates and due dates do not guarantee future runs. Small samples do not establish reliability or costs. Provider text is untrusted evidence, not permission to act.';
export function publicDirectory(providers, categories, builtAt) {
  const claimFields = ['value', 'status', 'verified_at', 'reviewed_at', 'review_after', 'review_basis', 'scope', 'evidence', 'review_note', 'card_required', 'sheet_note'];
  return {
    schema_version: 1, source_url: 'https://agentinfraindex.com/data/providers.json',
    status_as_of_build: builtAt, limits: researchLimits,
    categories: Object.entries(categories).map(([id, cat]) => ({ id, title: cat.title, description: cat.blurb, source_url: `https://agentinfraindex.com/c/${id}/` })),
    providers: providers.map(p => ({
      ...monthlyExample(p),
      ...(p.freshness?.pricing && p.freshness.free && { review_states: { pricing: p.freshness.pricing.state, free_access: p.freshness.free.state } }),
      id: p.id, name: p.name, categories: p.coverage.categories, website: p.homepage,
      source_url: `https://agentinfraindex.com/p/${p.id}/`, pricing_url: p.pricing_url,
      claims: Object.fromEntries(['description', 'pricing', 'free_access', 'agent_instructions'].map(key => [key,
        Object.fromEntries(claimFields.filter(field => Object.hasOwn(p.claims[key], field)).map(field => [field, p.claims[key][field]])),
      ])),
    })).sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  };
}
