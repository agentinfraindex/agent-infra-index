import type { Env, SolutionData } from '../../functions/types';

export function readSolutions(assets: Env['ASSETS'], request: Request): Promise<SolutionData>;
export function solutionResponse(request: Request, assets: Env['ASSETS'], setup?: boolean, now?: Date): Promise<Response>;
