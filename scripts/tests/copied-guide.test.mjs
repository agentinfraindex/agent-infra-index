import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../../providers.json' with { type: 'json' };
import { agentInstructions } from '../../site/src/lib/agent-instructions.mjs';

test('copied guides include reviewed documentation without duplicating existing links', () => {
  for (const p of data) {
    const guide = p.claims.agent_instructions;
    const text = agentInstructions(p, { pending: true });
    assert.ok(text.includes(guide.value), p.id);
    assert.ok(guide.evidence.sources.some(source => text.includes(source.url)), p.id);
    if (guide.evidence.sources.some(source => guide.value.includes(source.url))) {
      assert.ok(text.endsWith(guide.value + '\n'), p.id);
    }
  }
});

test('missing citations are added to the copy without changing the saved guide', () => {
  const url = 'https://example.org/docs';
  const guide = { value: 'Start here.', evidence: { sources: [{ url }] } };
  const provider = { name: 'Example', claims: { agent_instructions: guide } };
  assert.ok(agentInstructions(provider).endsWith('Start here.\n\nOfficial documentation · ' + url + '\n'));
  assert.equal(guide.value, 'Start here.');
});
