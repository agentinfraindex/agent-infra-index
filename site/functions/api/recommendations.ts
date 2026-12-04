import { recommendationResponse } from "../../src/lib/recommendation-request.mjs";
export const onRequest = context => recommendationResponse(context.request, context.env.ASSETS);
