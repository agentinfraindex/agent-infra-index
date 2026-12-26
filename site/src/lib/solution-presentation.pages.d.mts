import type { findSolutions } from './solutions.mjs';

type Answer = ReturnType<typeof findSolutions>;
export function solutionHtml(answer: Answer): string;
export function solutionMarkdown(answer: Answer): string;
