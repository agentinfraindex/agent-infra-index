import type { Claim, ClaimKey, ProviderClaims, ProviderFreshness, ReviewItem } from './claims';
import type { ProviderCoverage } from './coverage';

export interface Provider {
  id: string;
  name: string;
  homepage: string;
  pricing_url: string;
  category: string;
  claims: ProviderClaims;
}

export type ProviderList = Provider[];

// JSON imports widen literals to strings until validateProviders checks them.
type ClaimInput = Omit<Claim, 'status' | 'card_required' | 'review_basis'> & {
  review_basis?: string;
  status: string;
  card_required?: boolean | string | null;
};
export type ProviderInput = Omit<Provider, 'claims'> & { claims: Record<ClaimKey, ClaimInput> };

export interface Category {
  title: string;
  short: string;
  blurb: string;
  archived: boolean;
}

export type CategoryMap = Record<string, Category>;
export type CatalogProvider = Provider & { coverage: ProviderCoverage };

export interface ProviderRecord extends CatalogProvider {
  slug: string;
  sourceCheck: null;
  freshness: ProviderFreshness;
  openSourceReviews: Pick<ReviewItem, 'url' | 'last_seen'>[];
}
