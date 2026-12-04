import { submissionSchema } from '../../lib/submission-schema.mjs';

export function GET() {
  return Response.json(submissionSchema);
}
