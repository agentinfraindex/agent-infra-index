import type { Env } from "../types";
import { recommendationResponse } from "../../src/lib/recommendation-request.mjs";
export const onRequest: PagesFunction<Env> = context => recommendationResponse(context.request, context.env.ASSETS);
