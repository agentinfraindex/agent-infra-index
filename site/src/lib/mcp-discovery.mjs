// Registry manifest and client configuration share the same published endpoint.
import server from '../../../server.json' with { type: 'json' };

export const endpoint = server.remotes[0].url;
export const clientName = 'agent-infra-index';
export const cursorServer = { url: endpoint };
export const cursorConfig = JSON.stringify({ mcpServers: { [clientName]: cursorServer } }, null, 2);
// https://cursor.com/docs/mcp/install-links — encode the inner transport object.
export const cursorInstallUrl = `cursor://anysphere.cursor-deeplink/mcp/install?name=${encodeURIComponent(clientName)}&config=${encodeURIComponent(Buffer.from(JSON.stringify(cursorServer)).toString('base64'))}`;
