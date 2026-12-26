import type { Env, MarkdownBundle } from '../../functions/types';

export function canonicalHostRedirect(request: Request): Response | null;
export function negotiatePage(request: Request, response: Response, markdown: string, options?: { staticPage?: boolean }): Response;
export function createMiddleware(markdown: MarkdownBundle): PagesFunction<Env>;
