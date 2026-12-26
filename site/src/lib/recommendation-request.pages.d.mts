import type { Env, Job } from '../../functions/types';

export function readDecisionData(assets: Env['ASSETS'], request: Request): Promise<Job[]>;
export function recommendationResponse(request: Request, assets: Env['ASSETS'], now?: Date): Promise<Response>;
