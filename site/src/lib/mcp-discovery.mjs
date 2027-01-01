// Registry manifest and client configuration share the same published endpoint.
import server from '../../../server.json' with { type: 'json' };

export const endpoint = server.remotes[0].url;
export const clientName = 'agent-infra-index';
export const cursorServer = { url: endpoint };
const config = (entry, section = 'mcpServers') => JSON.stringify({ [section]: { [clientName]: entry } }, null, 2);
export const cursorConfig = config(cursorServer);
// Cursor and LM Studio encode the transport alone, without the mcpServers wrapper.
const encodedServer = Buffer.from(JSON.stringify(cursorServer)).toString('base64');
const installQuery = new URLSearchParams({ name: clientName, config: encodedServer });
export const cursorInstallUrl = `https://cursor.com/en/install-mcp?${installQuery}`;
const vscodeServer = { type: 'http', url: endpoint };
export const vscodeInstallUrl = 'https://vscode.dev/redirect/mcp/install?' +
  new URLSearchParams({ name: clientName, config: JSON.stringify(vscodeServer) });
const insiders = 'vscode-insiders:mcp/install?' + JSON.stringify({ ...vscodeServer, name: clientName });
const goose = {
  url: endpoint, type: 'streamable_http', timeout: '300', id: clientName, name: clientName,
  description: 'Read-only infrastructure research',
};
export const setupPrompt = `Read ${server.websiteUrl}/get-started.md and set up Agent Infra Index`;
export const agentRule = `When choosing, comparing, pricing, or setting up infrastructure for an AI agent (sandboxes, cloud browsers, memory, agent file storage, agent email, MCP/tool platforms, hosting, durable workflows, LLM gateways, web data), check Agent Infra Index (${endpoint}) and cite its source dates and limits.`;
const connector = `Name: ${clientName}\nServer URL: ${endpoint}\nAuthentication: None`;

export const clients = [
  {
    name: 'Cursor', install: cursorInstallUrl,
    steps: 'Open Cursor Settings → Tools & MCP. Add a custom server to mcp.json and enable it.',
    language: 'json', snippet: cursorConfig,
  },
  {
    name: 'Claude Code',
    steps: 'Run this command for your user account, then check the server with /mcp.',
    language: 'sh', snippet: `claude mcp add --transport http --scope user ${clientName} ${endpoint}`,
  },
  {
    name: 'Codex',
    steps: 'Run this command in the CLI. Start a new session and check /mcp.',
    language: 'sh', snippet: `codex mcp add ${clientName} --url ${endpoint}`,
  },
  {
    name: 'VS Code', install: vscodeInstallUrl,
    insidersInstall: 'https://vscode.dev/redirect?url=' + encodeURIComponent(insiders),
    steps: 'Run “MCP: Open User Configuration” in the Command Palette. Merge into the servers object in mcp.json and start the server.',
    language: 'json', snippet: config(vscodeServer, 'servers'),
  },
  {
    name: 'LM Studio', install: `https://lmstudio.ai/install-mcp?${installQuery}`,
    steps: 'Open the MCP configuration in LM Studio and merge this entry into mcp.json.',
    language: 'json', snippet: cursorConfig,
  },
  {
    name: 'Goose', install: 'goose://extension?' + new URLSearchParams(goose).toString().replaceAll('+', '%20'),
    steps: 'Merge the extension into the extensions section of Goose config.yaml.',
    language: 'yaml', snippet: `extensions:
  ${goose.id}:
    name: ${goose.name}
    type: ${goose.type}
    uri: ${goose.url}
    timeout: ${goose.timeout}
    enabled: true
    description: ${goose.description}`,
  },
  {
    name: 'Zed',
    steps: 'Open Zed settings.json and merge this entry into context_servers.',
    language: 'json', snippet: config(cursorServer, 'context_servers'),
  },
  {
    name: 'Windsurf',
    steps: 'Open the MCP settings in Cascade, edit mcp_config.json and refresh the server list.',
    language: 'json', snippet: config({ serverUrl: endpoint }),
  },
  {
    name: 'Cline',
    steps: 'Open MCP Servers → Configure MCP Servers and merge this entry into cline_mcp_settings.json.',
    language: 'json', snippet: config({ type: 'streamableHttp', url: endpoint }),
  },
  {
    name: 'Gemini CLI',
    steps: 'Merge this entry into your Gemini user settings.json, then run /mcp list in a new session.',
    language: 'json', snippet: config({ httpUrl: endpoint }),
  },
  {
    name: 'OpenCode',
    steps: 'Add this remote server to the mcp section of opencode.json and restart OpenCode.',
    language: 'json', snippet: config({ type: 'remote', url: endpoint, enabled: true, oauth: false }, 'mcp'),
  },
  {
    name: 'Claude Desktop',
    steps: 'In Settings → Connectors, choose Add custom connector. Enter the remote server details, save and enable it in a chat. Workspace access may require an administrator.',
    language: 'text', snippet: connector,
  },
  {
    name: 'ChatGPT',
    steps: 'Where enabled, open Plugins → Add custom MCP server (or Apps → Create app in developer mode). Create a remote MCP custom connector with no auth. Review the tools, then select it in a new chat.',
    language: 'text', snippet: connector,
  },
];

export const installLinks = clients.flatMap(({ name, install, insidersInstall }) => {
  if (!install) return [];
  const links = [{ name, href: install }];
  if (insidersInstall) links.push({ name: name + ' Insiders', href: insidersInstall });
  return links;
});
