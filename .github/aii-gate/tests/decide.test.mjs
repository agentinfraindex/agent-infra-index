import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, BOT_LOGIN, BOT_EMAIL } from '../decide.mjs';

const R = { full_name: 'agentinfraindex/agent-infra-index' };
const pr = (o = {}) => ({ number: 9, user: { login: BOT_LOGIN }, head: { sha: 'a'.repeat(40), repo: R }, base: { repo: R }, ...o });
const c = (o = {}) => ({ sha: 'b'.repeat(40), author_email: BOT_EMAIL, committer_email: BOT_EMAIL, message: 'Fix typo', patch_id: 'p1', ...o });

test('internal app PR passes', () => assert.equal(decide({ pr: pr(), commits: [c()], files: ['data/x.json'] }).path, 'internal'));
test('fork PR blocked', () => assert.equal(decide({ pr: pr({ head: { sha: 'a'.repeat(40), repo: { full_name: 'x/fork' } } }), commits: [c()], files: ['a'] }).ok, false));
test('human-opened PR blocked', () => assert.equal(decide({ pr: pr({ user: { login: 'someone' } }), commits: [c()], files: ['a'] }).ok, false));
test('foreign commit author blocked', () => assert.equal(decide({ pr: pr(), commits: [c({ author_email: 'outside@example.invalid' })], files: ['a'] }).ok, false));
test('foreign committer blocked', () => assert.equal(decide({ pr: pr(), commits: [c({ committer_email: 'noreply@github.com' })], files: ['a'] }).ok, false));
test('co-author line blocked', () => assert.equal(decide({ pr: pr(), commits: [c({ message: 'x\n\nCo-authored-by: A <a@b.c>' })], files: ['a'] }).ok, false));
test('re-authored outside work blocked', () => assert.equal(decide({ pr: pr(), commits: [c()], files: ['a'], outsidePatchIds: new Set(['p1']) }).ok, false));
for (const f of ['.github/workflows/ci.yml', '.github/aii-gate/decide.mjs', '.gitleaks.toml', 'scripts/check-public.sh', 'scripts/check-public.allow'])
  test(`protected path ${f} blocked`, () => assert.equal(decide({ pr: pr(), commits: [c()], files: [f] }).ok, false));
test('outside PR approved for exact SHA passes', () => {
  const p = pr({ user: { login: 'someone' } });
  assert.equal(decide({ pr: p, commits: [c({ author_email: 'o@x' })], files: ['a'], approval: { pr: 9, sha: p.head.sha } }).path, 'approved');
});
test('approval for an older SHA does not pass', () => {
  const p = pr({ user: { login: 'someone' } });
  assert.equal(decide({ pr: p, commits: [c({ author_email: 'o@x' })], files: ['a'], approval: { pr: 9, sha: 'c'.repeat(40) } }).ok, false);
});
test('approval for another PR does not pass', () => {
  const p = pr({ user: { login: 'someone' } });
  assert.equal(decide({ pr: p, commits: [c({ author_email: 'o@x' })], files: ['a'], approval: { pr: 10, sha: p.head.sha } }).ok, false);
});
test('bot PR touching the gate passes only with approval', () => {
  const p = pr();
  assert.equal(decide({ pr: p, commits: [c()], files: ['.github/workflows/aii-approval.yml'], approval: { pr: 9, sha: p.head.sha } }).path, 'approved');
});
