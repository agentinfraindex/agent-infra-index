export type CoverageState = 'active' | 'lower_frequency' | 'awaiting_verification' | 'archived';

interface ArchiveEvidence {
  url: string;
  recorded_at: string;
  replacement_provider_id?: string | null;
}

export interface CoverageRegistryRecord {
  provider_id: string;
  categories: string[];
  state: CoverageState;
  source_refresh_days: 7 | 14 | 28;
  reason?: string;
  recorded_at?: string;
  archive?: ArchiveEvidence & { reason: 'confirmed_discontinuation' | 'superseded_duplicate' };
}

// The catalog exposes only this projection of each registry entry.
export interface ProviderCoverage {
  categories: string[];
  source_refresh_days: CoverageRegistryRecord['source_refresh_days'];
  archived: boolean;
  archive: Required<ArchiveEvidence> | null;
}

export interface BenchmarkCoverage {
  coverage_week: string;
  coverage_checked_at: string;
  coverage_measured: number;
  unmeasured: {
    provider: string;
    name: string;
    slug: string;
    kind: 'browser' | 'sandbox';
    week: string;
    reason: 'budget_review' | 'allowance_limit' | 'maintenance_review' | 'not_recorded';
  }[];
  publication_ready: boolean;
}

export interface BenchmarkSchedule {
  last_tested: string | null;
  next_due: string | null;
  next_retest: string | null;
  queue: 'new' | 'early' | 'quarterly' | 'current';
  enrollment: 'enrolled' | 'held' | 'unconfigured';
  first_week: string | null;
}
