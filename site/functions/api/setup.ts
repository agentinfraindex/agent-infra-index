import { solutionResponse } from "../../src/lib/solution-request.mjs";
export const onRequest = context => solutionResponse(context.request, context.env.ASSETS, true);
