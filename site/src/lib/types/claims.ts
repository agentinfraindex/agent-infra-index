export type ClaimStatus = 'confirmed' | 'unverified' | 'needs_review';
export type ClaimReviewState = ClaimStatus | 'overdue' | 'source_unavailable';
export type FreeAccessValue =
  | 'free_plan' | 'recurring_allowance' | 'intro_credit' | 'trial' | 'free_beta'
  | 'paid_only' | 'free_software' | 'free_listing' | 'unknown';

// Existing free-tier sheets use these three strings for the card requirement.
export type CardRequired = boolean | 'yes' | 'no' | 'unknown';

export interface Evidence {
  url: string;
  note: string;
  sources?: { label: string; url: string }[];
}

export interface ClaimWindow {
  status: ClaimStatus;
  verified_at: string | null;
  review_after: string | null;
}

export interface Claim<Value = string | null, Card extends CardRequired = boolean> extends ClaimWindow {
  value: Value;
  scope: Record<string, string | undefined>;
  evidence: Evidence;
  origin?: string;
  review_basis?: 'software' | 'protocol';
  reviewed_at?: string | null;
  review_note?: string;
  card_required?: Card | null;
}

export interface ProviderClaims {
  pricing: Claim;
  free_access: Claim<FreeAccessValue, CardRequired> & { sheet_note?: string };
  agent_instructions: Claim<string>;
  description: Claim<string>;
}

export type ClaimKey = keyof ProviderClaims;

export interface ClaimContext {
  pending: boolean;
  unavailable: boolean;
}

export type DateInput = Date | string | number;
export type ClaimOptions = Partial<ClaimContext> & { now?: DateInput };

export interface ClaimPresentation {
  state: ClaimReviewState;
  current: boolean;
  label: string;
  date: string | null;
  detail: string;
}

export interface ProviderFreshness {
  pricing: ClaimPresentation;
  free: ClaimPresentation;
  guide: ClaimPresentation;
  description: ClaimPresentation;
  contexts: Record<ClaimKey, ClaimContext>;
  access: { label: string; ongoing: boolean | null; known: boolean };
}

export interface ReviewItem {
  id: string;
  provider_id: string;
  provider?: string;
  kind: 'source_change' | 'source_unavailable' | 'claim_review';
  field?: ClaimKey;
  url: string;
  status: 'open' | 'resolved';
  reason?: string;
  first_seen: string;
  last_seen: string;
  resolved_at?: string | null;
  resolution?: string;
}

export interface ReviewQueue {
  items: ReviewItem[];
}
