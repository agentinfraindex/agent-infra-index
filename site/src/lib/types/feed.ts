import type { Evidence } from './claims';

export interface DirectoryChange {
  id: string;
  date: string;
  updated_at?: string;
  provider: string;
  change: string;
  kind?: string;
  title?: string;
  url?: string;
  review?: {
    status: string;
    reviewed_at: string;
    sources: NonNullable<Evidence['sources']>;
  };
}

export interface DiscoveryRelease {
  id: string;
  name: string;
  url: string;
  headline?: string;
  tag?: string;
  audience: string;
  published_at: string;
  review?: {
    reviewed_at: string;
    change: string;
    audience: string;
    impact: string;
  };
}

export interface DiscoveryWeekSummary {
  week: string;
  url: string;
  updated: string;
  summary: string;
  limits: string;
}
