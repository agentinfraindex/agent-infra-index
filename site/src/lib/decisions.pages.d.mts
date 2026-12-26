import type { Job } from '../../functions/types';

type Constraints = {
  access: 'any' | 'free-plan' | 'recurring-allowance';
  evidence: 'any' | 'measured';
};
type Decision = Job & { constraints: Constraints };

export function readConstraints(params: URLSearchParams): Partial<Constraints> | null;
export function decide(job: Job, filters?: Partial<Constraints>, now?: Date): Decision;
export function decisionHtml(decision: Decision): string;
export function decisionSummaryHtml(decision: Decision): string;
export function decisionMarkdown(decision: Decision): string;
