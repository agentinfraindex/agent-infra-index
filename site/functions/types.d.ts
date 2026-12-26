import type { BenchmarkSchedule, ClaimKey } from '../src/lib/types';

// The .pages.d.mts declarations describe the JS helpers used by Functions.
// Only the Functions project resolves this suffix, leaving site inference intact.
// PagesFunction, fetch and HTMLRewriter come from @cloudflare/workers-types.
export interface Env {
  ASSETS: { fetch: typeof fetch };
}

export type MarkdownBundle = Record<string, string>;

interface DirectoryProvider {
  id: string;
  name: string;
  categories: string[];
  source_url: string;
  claims: Record<ClaimKey, {
    value: string | null;
    verified_at: string | null;
    reviewed_at?: string | null;
    review_after: string | null;
  }>;
}

interface GuideMetadata {
  id: string;
  title: string;
  url: string;
  updated: string;
  limits: string;
}

export interface Job extends GuideMetadata {
  options: { id: string; name: string }[];
}

export interface SolutionData {
  schema_version: number;
  providers: DirectoryProvider[];
  jobs: Job[];
  referenceGuides: GuideMetadata[];
}

interface Board {
  limits: string;
  rows: { provider: string; results_url: string; measured_at: string }[];
}

type Guide = GuideMetadata & { providers: string[] };

// Keep the JSON imports inferred so the build checks the actual exported fields.
export interface McpBundle {
  directory: {
    source_url: string;
    status_as_of_build: string;
    categories: { id: string; title: string }[];
    providers: DirectoryProvider[];
  };
  solutions: SolutionData;
  freeTier: { categories: { id: string; offers: { id: string; last_tested: string | null }[] }[] };
  schedule: Record<string, Pick<BenchmarkSchedule, 'last_tested' | 'next_due' | 'next_retest' | 'first_week'>>;
  boards: Record<'browsers' | 'sandboxes', Board>;
  jobs: Guide[];
  referenceGuides: (Guide & { source_url: string; keywords: string[] })[];
}
