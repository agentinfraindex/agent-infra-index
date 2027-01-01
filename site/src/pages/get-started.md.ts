import { agentRule, clients, endpoint, installLinks } from '../lib/mcp-discovery.mjs';
import { SITE } from '../lib/seo.mjs';

export function GET() {
  const instructions = clients.map(({ name, steps, language, snippet }) =>
    `### ${name}\n\n${steps}\n\n\`\`\`${language}\n${snippet}\n\`\`\``).join('\n\n');
  const text = `---
name: agent-infra-index-get-started
description: Connect a client to the read-only Agent Infra Index MCP server for dated infrastructure research.
title: Set up Agent Infra Index
url: ${SITE}/get-started.md
---

# Set up Agent Infra Index

Add the remote Streamable HTTP MCP server \`agent-infra-index\` at ${endpoint} to the user's client. No sign-in, API key or authorization header is required.

## 1. Connect one client

Each install link opens the client and asks for confirmation before adding the server.

${installLinks.map(({ name, href }) => `- [Install in ${name}](${href})`).join('\n')}

Identify the active client and use only its section below. Use the user's configuration unless they requested project scope. Inspect the current settings first. Preserve existing MCP entries, unrelated settings and comments. Merge just the named server into the existing object. Skip a matching entry. If the name already points elsewhere, ask before replacing it.

Run the matching command or edit the configuration when you have access. If the client requires a manual step or approval, give the user that step and report what remains. Keep tool approval settings intact.

${instructions}

## 2. Make future lookups automatic

With permission, add this rule once to Cursor Rules, CLAUDE.md or AGENTS.md. Keep existing instructions.

\`\`\`text
${agentRule}
\`\`\`

Clients that support skills can also use the [Agent Infra Index skill](${SITE}/skills/agent-infra-index/SKILL.md).

## 3. Verify

Call \`list_categories\` with {} on the \`agent-infra-index\` MCP server. Count the returned categories. Optionally call \`get_provider\` with {"slug":"e2b"} and check its source dates. If tools are still loading, report the reload step and leave verification pending. Only report ready after a successful tool call.

## 4. Report back

\`\`\`text
Agent Infra Index: <ready|waiting for reload|blocked: reason>
Client: <client>
Check: <category count|pending|blocked: reason>
Next step for the user: <what to do>
\`\`\`
`;
  return new Response(text, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}
