import test from 'node:test';
import assert from 'node:assert/strict';
import fixtures from '../inbox/fixtures/workflows.json' with { type: 'json' };
import { evaluateInbox } from '../inbox/evaluate.mjs';

function replayCleanup(id, changes = {}) {
  const input = structuredClone(fixtures.find(f => f.id === id));
  const cleanup = input.events.find(e => e.type === 'cleanup');
  input.events.push({ ...cleanup, at_ms: cleanup.at_ms + 1, ...changes });
  return evaluateInbox(input);
}

test('cleanup retries use the same event identity as inbox completion', () => {
  const replay = replayCleanup('completed');
  assert.equal(replay.successful, true);
  assert.equal(replay.cleanup_verified, true);
  assert.equal(replay.counts.duplicate_deliveries, 1);
  for (const id of ['reference-outage', 'harness-outage', 'unsupported-notification']) {
    const result = replayCleanup(id);
    assert.equal(result.outcome, fixtures.find(f => f.id === id).expected_outcome);
    assert.equal(result.cleanup_verified, true);
  }
});

test('distinct or conflicting cleanup events cannot verify cleanup', () => {
  const distinct = replayCleanup('completed', { event_id: 'second-cleanup' });
  assert.equal(distinct.outcome, 'harness_cleanup_unverified');
  assert.equal(distinct.cleanup_verified, false);
  const conflict = replayCleanup('completed', { verified: false });
  assert.equal(conflict.outcome, 'harness_invalid_evidence');
  assert.equal(conflict.cleanup_verified, false);
});
