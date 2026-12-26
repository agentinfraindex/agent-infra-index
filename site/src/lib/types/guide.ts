import type { ClaimKey, ClaimReviewState, ClaimWindow, Evidence } from './claims';
import type { Provider, ProviderRecord } from './provider';

export type GuideProvider = Provider & Partial<Pick<ProviderRecord, 'coverage' | 'freshness'>>;

interface SavedReference {
  field: ClaimKey;
  path: string;
  quote: string;
}

// A fact cites either exact excerpts from provider claims or its own dated review.
export type GuideRecord = {
  provider: string;
  field: string;
  display: string;
  plan: string;
} & ({ saved_refs: SavedReference[]; status?: never } | (ClaimWindow & {
  saved_refs?: never;
  source_url: string;
  sources?: Evidence['sources'];
  review_method: string;
}));

export type GuideClaim = ClaimWindow & { evidence: Pick<Evidence, 'url' | 'sources'> };
export type EvidenceDetails = SavedReference | { review_method?: string };

export type GuideEvidence = EvidenceDetails & {
  verified_at: string | null;
  review_after: string | null;
  source_url: string;
  sources: NonNullable<Evidence['sources']>;
  review_state: ClaimReviewState;
  review_label: string;
};

export interface GuideFact {
  state: 'unknown' | 'partial';
  display: string;
  plan: string;
  evidence: GuideEvidence[];
}
