export const workloadAuthorizationGrants = {
  id: 'workload-authorization-grants',
  title: 'Who issues and accepts Workload Authorization Grants',
  url: '/guides/workload-authorization-grants/',
  updated: '2026-12-09',
  source_url: 'https://agentinfraindex.com/data/workload-authorization-grants.json',
  description: 'Workload Authorization Grant issuers, evidence for MCP services that accept grants, and measured revocation latency with 10-second access tokens.',
  disclosure: 'Published by Agent Infra Index. Not affiliated with or endorsed by Anthropic or the IETF.',
  limits: 'The small sample covers one run on a single host over loopback, with a mock issuer and five trials per mode. Token lifetimes, caching, networks and the number of workers can differ in real deployments. Agent Infra Index makes no recommendation.',
  keywords: ['wag', 'workload authorization grants', 'workload authorization grant', 'who issues and accepts workload authorization grants', 'wag revocation latency'],
};

const draft = 'https://datatracker.ietf.org/doc/html/draft-carleton-workload-authz-grant-02';
const accept = 'https://platform.claude.com/docs/en/managed-agents/accept-workload-authorization-grants';
const issue = 'https://platform.claude.com/docs/en/managed-agents/workload-authorization-grants';
const extension = 'https://github.com/modelcontextprotocol/ext-auth/blob/main/specification/experimental/workload-identity-federation.mdx';
const tagTokens = 'https://claude.com/docs/claude-tag/admins/federated-access/token-reference';
const tagServer = 'https://claude.com/docs/claude-tag/admins/federated-access/authorization-server';
const announcement = 'https://claude.com/resources/articles/workload-authorization-grant';
const posthog = 'https://posthog.com/docs/api/oidc/claude-managed-agents';
const defakto = 'https://github.com/defakto-security/wag-k8s';
const authorPost = 'https://aaronparecki.com/2026/12/08/12/workload-authorization-grant';
const kit = 'https://github.com/agentinfraindex/wag-verifier-kit';

const sources = [
  { url: draft, label: 'IETF Datatracker', supports: 'Draft status, token exchange (§5), JWT claims (§5.1), authorization policy (§6.2) and open issues (§9).' },
  { url: accept, label: 'Managed Agents grant checks', supports: 'Signing algorithm, grant lifetime, platform claims, access-token validation and the difference from Claude Tag.' },
  { url: issue, label: 'Managed Agents grant documentation', supports: 'Credential vaults and beta availability by request.' },
  { url: extension, label: 'Experimental MCP extension', supports: 'Workload identity federation, the required resource parameter and MCP server requirements.' },
  { url: tagTokens, label: 'Claude Tag token reference', supports: 'Lifetime and revocation limits for Claude Tag tokens.' },
  { url: tagServer, label: 'Claude Tag authorization server documentation', supports: 'Exchange of a Claude Tag identity token at an authorization server.' },
  { url: announcement, label: 'Anthropic announcement', supports: 'Beta availability, identity provider support, MCP service claims and internal use at CVS Health.' },
  { url: posthog, label: 'PostHog documentation', supports: 'Project URL, trusted-workload policy, grant lifetime, project tokens and rollout.' },
  { url: defakto, label: 'Defakto repository', supports: 'WAG issuance for Kubernetes pods using SPIFFE IDs.' },
  { url: authorPost, label: 'Author’s blog post', supports: 'The December 8 adoption-call report and planned Okta support.' },
  { url: kit, label: 'Agent Infra Index verifier kit', supports: 'Node and Python verifiers, the mock issuer, revocation test and measurement setup.' },
];

const overview = [
  {
    label: 'Internet-Draft, not a standard',
    text: 'The individual Internet-Draft draft-carleton-workload-authz-grant-02 is dated November 2, 2026 and expires May 6, 2027. Its intended status is Informational. Its authors are from Anthropic, OpenAI, Okta, Defakto Security and Ping Identity. It describes itself as “an early, exploratory individual draft” and says every aspect is subject to change or withdrawal. The IETF Datatracker states that the draft has no formal standing and carries no IETF endorsement.',
    source_urls: [draft],
  },
  {
    label: 'IETF process',
    text: 'A December 8, 2026 post by one of the draft\'s authors states the draft is in an adoption call in the IETF WIMSE working group.',
    source_urls: [authorPost],
  },
  {
    label: 'Token exchange',
    text: 'A platform’s Workload Identity Provider signs a JSON Web Token (JWT) identifying one agent. The agent presents it as an RFC 7523 JWT bearer authorization grant at the token endpoint of an OAuth authorization server (AS). The AS is configured once to trust the provider. Under §5, the AS must not require a separate client registration for each agent or issue a refresh token for this grant. The request carries grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer and the signed JWT in assertion. The resource parameter identifies the target. The AS returns its own access token, which the MCP server validates as it would any other access token.',
    source_urls: [draft, accept],
  },
  {
    label: 'Grant header and claims',
    text: 'Section 5.1 requires the JWT header typ to be oauth-wag+jwt. The required claims are iss, sub (the agent identifier), aud (the AS issuer), exp, iat and jti. Both scope and nickname are optional. The nickname is for display only and cannot be used for authorization.',
    source_urls: [draft],
  },
  {
    label: 'Claude Managed Agents grants',
    text: 'The grant expires at most 45 seconds after issue. Managed Agents adds nbf, tenant, workspace, agent_id and platform=managed_agents. The aud_tenant claim is optional. The grant checks currently require ES256 for alg and exclude both none and HMAC algorithms.',
    source_urls: [accept],
  },
  {
    label: 'Revocation in the draft',
    text: 'Revision -02 defines no revocation list, status list or introspection mechanism for grants. Its open issues include agent ownership, proof of possession and replay. Under §6.2 the AS decides what access to grant according to its own policy.',
    source_urls: [draft],
  },
  {
    label: 'Claude Tag token revocation',
    text: 'The Claude Tag token reference says Claude Tag tokens cannot be revoked before expiry and have no revocation list or introspection endpoint.',
    source_urls: [tagTokens],
  },
  {
    label: 'Index reading',
    text: 'When an AS refuses an issuer and subject together, it stops issuing new access tokens for that agent. An access token already issued remains valid until expiry unless the resource server adds its own check. The remaining access-token lifetime bounds that gap.',
    source_urls: [draft, accept],
  },
  {
    label: 'Experimental MCP extension',
    text: 'The experimental MCP ext-auth workload identity federation extension bases its approach on WAG. It makes the resource parameter mandatory and adds no requirements for MCP servers.',
    source_urls: [extension],
  },
];

const issuers = [
  {
    name: 'Claude Managed Agents',
    role: 'Issues WAGs from a credential vault.',
    status: 'Beta, available by request in the documentation. The announcement describes a private beta for hosted and self-hosted Managed Agents.',
    source_urls: [issue, announcement],
  },
  {
    name: 'Claude Tag',
    role: 'Issues identity tokens based on the draft. Their format differs from Managed Agents grants and they do not pass the Managed Agents checks.',
    status: 'Public beta per the announcement.',
    source_urls: [announcement, tagServer, accept],
  },
  {
    name: 'Defakto',
    role: 'Its public repository describes issuing WAGs to Kubernetes pods with SPIFFE IDs as the subject.',
    status: 'The announcement identifies Defakto as an agentic identity provider that already supports WAG.',
    source_urls: [announcement, defakto],
  },
  {
    name: 'Okta',
    role: 'Identity provider building WAG support.',
    status: 'Not available per source. The announcement describes work in progress, and the author’s post says support is coming to the Okta platform.',
    source_urls: [announcement, authorPost],
  },
];

const acceptors = [
  {
    name: 'PostHog',
    claim: 'A Claude Managed Agents session can use a WAG to access the PostHog MCP server. PostHog checks the grant against a trusted-workload policy and returns a short-lived project token. The grant is single use, expires in 45 seconds and requires the project URL in aud_tenant. PostHog describes a gradual rollout to all accounts.',
    evidence: 'Vendor documentation',
    source_urls: [posthog],
  },
  {
    name: 'Datadog',
    claim: 'Anthropic says the Datadog MCP server supports WAG. Agent Infra Index found no Datadog WAG documentation page on December 9, 2026. Implementation details are unknown.',
    evidence: 'Third-party claim only',
    source_urls: [announcement],
  },
  {
    name: 'CVS Health',
    claim: 'Anthropic says CVS Health uses WAG to connect agents built on Claude Managed Agents to its internal MCP servers.',
    evidence: 'Announcement only. Internal use, not a public service.',
    source_urls: [announcement],
  },
];

const measurement = {
  measured_at: '2026-12-09',
  source_url: kit,
  setup: 'Agent Infra Index measured the time from revoking agent A to its first rejected MCP call. All services ran on one host over loopback using a mock workload identity provider. Access tokens lasted 10 seconds. The test polled every 50 ms for five trials per mode. Agent B continued making calls and was never revoked.',
  rows: [
    { mode: 'Mock issuer stops signing for agent A', p50_ms: 9991, max_ms: 10001, agent_b_failures: 0, source_url: kit },
    { mode: 'AS refuses agent A’s issuer and subject at the token endpoint', p50_ms: 9977, max_ms: 10009, agent_b_failures: 0, source_url: kit },
    { mode: 'AS refuses agent A and the MCP server checks the kit’s denylist on every call', p50_ms: 54, max_ms: 55, agent_b_failures: 0, source_url: kit },
  ],
  result: 'Across all 15 trials, agent B completed 1,793 calls with zero failures. The first two medians track the 10-second access-token lifetime. The third is limited by the 50 ms poll interval.',
  implementation: 'The MIT-licensed kit includes Node and Python verifiers, a mock issuer and a revocation test. The kit chooses ES256 access tokens with type at+jwt, a wag_iss claim and a 60-second default lifetime. This run used 10 seconds. WAG does not define that access-token format. The MCP-side denylist is a kit extension outside both WAG and the Claude documentation.',
};

export function workloadAuthorizationGrantsDataset() {
  return {
    schema_version: 1, ...workloadAuthorizationGrants, sources, overview, issuers, acceptors, measurement,
    summary: {
      text: 'Claude Managed Agents issues grants in beta. PostHog documents accepting them for its MCP server. The evidence for Datadog support and internal use at CVS Health comes from Anthropic’s announcement.',
      source_urls: [issue, posthog, announcement],
    },
    identity_providers: {
      text: 'The announcement places Okta and Defakto between agents and MCP servers in the role of identity providers.',
      source_url: announcement,
    },
  };
}
