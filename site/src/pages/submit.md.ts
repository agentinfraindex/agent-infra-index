export function GET() {
  const text = `# Contribute to Agent Infra Index

Use repository issue forms or a pull request to suggest developer infrastructure for AI agents. Edit the canonical providers.json and matching data/coverage/registry.json entry. Include a dated public source for each claim, mark unknowns as unknown, and disclose vendor affiliations. See CONTRIBUTING.md in the repository for the complete schema and review requirements.

Listings cannot be bought. Do not submit secrets, tokens or personal information in public issues or pull requests.

Agent Infra Index — hello@agentinfraindex.com
`;
  return new Response(text, {headers: {'Content-Type': 'text/markdown; charset=utf-8'}});
}
