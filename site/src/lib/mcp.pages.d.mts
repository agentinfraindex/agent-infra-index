import type { McpBundle } from '../../functions/types';

export function mcpResponse(request: Request, data: McpBundle): Promise<Response>;
