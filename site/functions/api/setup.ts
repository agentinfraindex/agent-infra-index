import type { Env } from "../types";
import { solutionResponse } from "../../src/lib/solution-request.mjs";
export const onRequest: PagesFunction<Env> = context => solutionResponse(context.request, context.env.ASSETS, true);
