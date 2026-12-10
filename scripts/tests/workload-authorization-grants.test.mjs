import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workloadAuthorizationGrantsDataset } from '../../site/src/lib/workload-authorization-grants.mjs';

const guide = workloadAuthorizationGrantsDataset();

test('issuer status and acceptor evidence stay attached to the correct entity and source', () => {
  assert.deepEqual(guide.issuers.map(row => row.name), ['Claude Managed Agents', 'Claude Tag', 'Defakto', 'Okta']);
  assert.match(guide.issuers[1].role, /do not pass the Managed Agents checks/);
  assert.match(guide.issuers[3].status, /^Not available per source/);
  assert.deepEqual(guide.acceptors.map(row => [row.name, row.evidence, new URL(row.source_urls[0]).hostname]), [
    ['PostHog', 'Vendor documentation', 'posthog.com'],
    ['Datadog', 'Third-party claim only', 'claude.com'],
    ['CVS Health', 'Announcement only. Internal use, not a public service.', 'claude.com'],
  ]);
});

test('the three revocation modes retain their measured medians, maxima and control failures', () => {
  assert.equal(guide.measurement.measured_at, '2026-12-09');
  assert.deepEqual(guide.measurement.rows.map(row => [row.mode, row.p50_ms, row.max_ms, row.agent_b_failures]), [
    ['Mock issuer stops signing for agent A', 9991, 10001, 0],
    ['AS refuses agent A’s issuer and subject at the token endpoint', 9977, 10009, 0],
    ['AS refuses agent A and the MCP server checks the kit’s denylist on every call', 54, 55, 0],
  ]);
  assert.match(guide.measurement.result, /15 trials, agent B completed 1,793 calls with zero failures/);
});
