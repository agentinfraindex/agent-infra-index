import type { SolutionData } from '../../functions/types';

type Filters = Record<'category' | 'card' | 'access' | 'measured' | 'gpu', string>;

export function parseSolutionQuery(params: URLSearchParams): { query: string; filters: Partial<Filters> } | null;
export function findSolutions(data: SolutionData, query: string, filters?: Partial<Filters>, now?: Date): {
  query: string;
  requirements: Filters & { task: string | null; capabilities: unknown[] };
  results: unknown[];
  guides: unknown[];
  total_matches: number;
};
