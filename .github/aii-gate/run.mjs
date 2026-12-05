// aii-approval gate. Runs on pull_request_target from the base branch copy and never checks out
// or executes PR code: it only reads git objects. Every read uses ONE pinned head SHA, and both
// verdicts are posted as commit statuses on that SHA.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { decide, internalBlockers, parseLog } from './decide.mjs';

const env = process.env;
const REPO = env.GITHUB_REPOSITORY;
const ev = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
const pr = ev.pull_request;
const SHA = pr.head.sha; // pinned once
const runUrl = `${env.GITHUB_SERVER_URL}/${REPO}/actions/runs/${env.GITHUB_RUN_ID}`;
const gh = async (method, p, body) => {
  const r = await fetch(`https://api.github.com${p}`, {
    method, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'aii-gate', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(`${method} ${p.split('?')[0]} -> ${r.status}`);
  return r.json();
};
const post = (context, s) => gh('POST', `/repos/${REPO}/statuses/${SHA}`, { context, state: s.state, description: s.description.slice(0, 140), target_url: runUrl });
const MAX_PAYLOAD = 900 * 1024;
const git = (...a) => execFileSync('git', ['-C', '/tmp/aii-pr', ...a], { maxBuffer: 256 * 1024 * 1024 }).toString();

await post('aii-privacy', { state: 'pending', description: `checking ${SHA.slice(0, 7)}` });
await post('aii-approval', { state: 'pending', description: `checking ${SHA.slice(0, 7)}` });

let commits = [], files = [], tree = null, base = null, complete = false;
try {
  execFileSync('git', ['init', '-q', '/tmp/aii-pr']);
  git('fetch', '-q', '--no-tags', '--filter=blob:none', `${env.GITHUB_SERVER_URL}/${REPO}.git`,
    `+refs/heads/${pr.base.ref}:refs/aii/base`, `+refs/pull/${pr.number}/head:refs/aii/head`);
  git('cat-file', '-e', `${SHA}^{commit}`); // pinned revision must be present
  base = git('merge-base', 'refs/aii/base', SHA).trim();
  tree = git('rev-parse', `${SHA}^{tree}`).trim();
  commits = parseLog(git('log', '--no-color', '--format=%H%x00%ae%x00%ce%x00%B%x1e', `${base}..${SHA}`));
  files = git('diff', '--no-renames', '--name-only', '-z', base, SHA).split('\0').filter(Boolean);
  const count = Number(git('rev-list', '--count', `${base}..${SHA}`).trim());
  complete = count === commits.length;
} catch (e) {
  console.log('could not read the change completely:', e.message.split('\n')[0]);
}

const blockers = internalBlockers({ repo: REPO, prUser: pr.user.login, headRepo: pr.head.repo && pr.head.repo.full_name, commits, files, complete });

let ledger = null;
try {
  const oidc = await (await fetch(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=aii-ledger`, { headers: { authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } })).json();
  // Everything a personal identifier could appear in: PR author/title/body and, per commit,
  // author and committer names and emails, co-author lines and the FULL message (subject + body).
  const identities = [pr.user.login];
  const texts = [pr.title || '', pr.body || ''];
  for (const c of commits) { identities.push(c.authorEmail, c.committerEmail, ...c.coAuthors); texts.push(c.message); }
  if (complete) git('log', '--no-color', '--format=%an%x00%cn', `${base}..${SHA}`).split('\n').flatMap((l) => l.split('\0')).forEach((n) => identities.push(n));
  const payload = JSON.stringify({ repo: REPO, pr: pr.number, sha: SHA, tree, base, complete, identities: identities.filter(Boolean), texts, blockers });
  if (payload.length > MAX_PAYLOAD) { complete = false; console.log('metadata too large to screen'); }
  else {
    const r = await fetch(`${env.AII_LEDGER_URL}/gate`, { method: 'POST', headers: { authorization: `Bearer ${oidc.value}`, 'content-type': 'application/json' }, body: payload });
    if (r.ok) ledger = await r.json(); else console.log('approval service returned', r.status);
  }
} catch (e) {
  console.log('approval service unreachable');
}

let headAtEnd = null;
try { headAtEnd = (await gh('GET', `/repos/${REPO}/pulls/${pr.number}`)).head.sha; } catch {}

const d = decide({ sha: SHA, tree, headAtEnd, complete, blockers, ledger });
await post('aii-privacy', d.privacy);
await post('aii-approval', d.approval);
const lines = [`revision ${SHA.slice(0, 7)}`, `aii-privacy: ${d.privacy.state} (${d.privacy.description})`, `aii-approval: ${d.approval.state} (${d.approval.description})`, ...blockers.map((b) => `- ${b}`)];
console.log(lines.join('\n'));
if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join('\n\n') + '\n');
process.exit(d.privacy.state === 'success' && d.approval.state === 'success' ? 0 : 1);
