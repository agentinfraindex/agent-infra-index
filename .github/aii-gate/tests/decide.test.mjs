import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, internalBlockers, parseLog, LIMITS, BOT_LOGIN } from '../decide.mjs';

const REPO = 'agentinfraindex/agent-infra-index';
const BOT = '365122332+agent-infra-index[bot]@users.noreply.github.com';
const SHA = 'a'.repeat(40), OLD = 'c'.repeat(40), TREE = 't'.repeat(40);
const c = (o = {}) => ({ sha: 'b'.repeat(40), authorEmail: BOT, committerEmail: BOT, coAuthors: [], ...o });
const facts = (o = {}) => ({ repo: REPO, prUser: BOT_LOGIN, headRepo: REPO, commits: [c()], files: ['data/x.json'], complete: true, ...o });
const ledger = (o = {}) => ({ privacyClean: true, recordTree: TREE, approvedSha: null, ...o });
const run = (blk, l, o = {}) => decide({ sha: SHA, tree: TREE, headAtEnd: SHA, complete: blk.complete !== false, blockers: internalBlockers(blk), ledger: l, ...o });

// Internal path
test('internal: recorded revision passes both', () => {
  const d = run(facts(), ledger());
  assert.equal(d.approval.state, 'success'); assert.equal(d.privacy.state, 'success');
});
test('internal: no private record waits', () => assert.equal(run(facts(), ledger({ recordTree: null })).approval.state, 'failure'));
test('internal: record for a different tree waits', () => assert.equal(run(facts(), ledger({ recordTree: 'x'.repeat(40) })).approval.state, 'failure'));
test('internal: bot copying outside work (no record) waits', () => assert.equal(run(facts(), ledger({ recordTree: null })).approval.state, 'failure'));
for (const [name, o] of [
  ['fork', { headRepo: 'someone/fork' }], ['human-opened', { prUser: 'someone' }],
  ['foreign author', { commits: [c({ authorEmail: 'outside-test@example.invalid' })] }],
  ['foreign committer', { commits: [c({ committerEmail: 'noreply@github.com' })] }],
  ['co-author line', { commits: [c({ coAuthors: ['A <a@example.invalid>'] })] }],
  ['no commits', { commits: [] }],
  ['protected workflow', { files: ['.github/workflows/ci.yml'] }], ['protected gate', { files: ['.github/aii-gate/run.mjs'] }],
  ['protected gitleaks', { files: ['.gitleaks.toml'] }], ['protected scanner', { files: ['scripts/check-public.sh'] }],
  ['protected allowlist', { files: ['scripts/check-public.allow'] }],
]) test(`internal path refused even with a record: ${name}`, () => assert.equal(run(facts(o), ledger()).approval.state, 'failure'));

// SHA pinning
test('pin: head moved mid-run errors both statuses', () => {
  const d = run(facts(), ledger({ approvedSha: SHA }), { headAtEnd: OLD });
  assert.equal(d.approval.state, 'error'); assert.equal(d.privacy.state, 'error');
});
test('pin: unknown head errors', () => assert.equal(run(facts(), ledger(), { headAtEnd: null }).approval.state, 'error'));
test('pin: approval for an older SHA does not pass', () => assert.equal(run(facts({ prUser: 'someone' }), ledger({ approvedSha: OLD })).approval.state, 'failure'));
test('pin: approval for the exact SHA passes', () => assert.equal(run(facts({ prUser: 'someone' }), ledger({ approvedSha: SHA })).approval.state, 'success'));
test('pin: description names only the short SHA', () => assert.match(run(facts({ prUser: 'someone' }), ledger()).approval.description, /aaaaaaa$/));

// Fail closed on incomplete reads
test('closed: incomplete read refuses the internal path', () => assert.equal(run(facts({ complete: false }), ledger()).approval.state, 'failure'));
test('closed: incomplete read is a hard privacy failure even with approval', () => {
  const d = run(facts({ complete: false }), ledger({ approvedSha: SHA, privacyClean: true }));
  assert.equal(d.privacy.state, 'failure'); assert.match(d.privacy.description, /could not be read completely/);
});
test('closed: incomplete read fails privacy even when the service says clean', () => assert.equal(run(facts({ complete: false, prUser: 'someone' }), ledger({ approvedSha: SHA, privacyClean: true })).privacy.state, 'failure'));
test('closed: incomplete read fails privacy with no service answer', () => assert.equal(run(facts({ complete: false }), null).privacy.state, 'failure'));
test('closed: privacy only passes when the read is complete and the service says clean', () => assert.equal(run(facts(), ledger({ privacyClean: true })).privacy.state, 'success'));
test('closed: too many commits', () => assert.equal(run(facts({ commits: Array.from({ length: LIMITS.commits + 1 }, () => c()) }), ledger()).approval.state, 'failure'));
test('closed: too many files', () => assert.equal(run(facts({ files: Array.from({ length: LIMITS.files + 1 }, (_, i) => `f${i}`) }), ledger()).approval.state, 'failure'));
test('closed: approval service unavailable fails both', () => {
  const d = run(facts(), null); assert.equal(d.approval.state, 'failure'); assert.equal(d.privacy.state, 'failure');
});
test('closed: missing privacy verdict fails privacy', () => assert.equal(run(facts(), ledger({ privacyClean: undefined })).privacy.state, 'failure'));

// Privacy is never waived
test('privacy: approved outside change with personal metadata still fails privacy', () => {
  const d = run(facts({ prUser: 'someone' }), ledger({ privacyClean: false, approvedSha: SHA }));
  assert.equal(d.approval.state, 'success'); assert.equal(d.privacy.state, 'failure');
});
test('privacy: internal recorded change with personal metadata still fails privacy', () => {
  const d = run(facts(), ledger({ privacyClean: false }));
  assert.equal(d.privacy.state, 'failure');
  assert.doesNotMatch(d.privacy.description, /@/);
});

// git log parsing
test('parseLog keeps the full message, subject and body', () => {
  const r = parseLog(`${SHA}\0${BOT}\0${BOT}\0Subject line\n\nBody text mentioning aii-privacy-canary\n\x1e`);
  assert.match(r[0].message, /Subject line/); assert.match(r[0].message, /aii-privacy-canary/);
});
test('parseLog reads emails and co-author trailers', () => {
  const out = `${SHA}\0${BOT}\0${BOT}\0Subject\n\nCo-authored-by: X <x@example.invalid>\n\x1e\n${OLD}\0a@example.invalid\0b@example.invalid\0Two\n\x1e`;
  const r = parseLog(out);
  assert.equal(r.length, 2); assert.deepEqual(r[0].coAuthors, ['X <x@example.invalid>']); assert.equal(r[1].authorEmail, 'a@example.invalid');
});
