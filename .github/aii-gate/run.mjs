// Runs in pull_request_target from the BASE branch copy. Never checks out or executes PR code.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { decide, BOT_LOGIN } from './decide.mjs';

const { GITHUB_TOKEN, GITHUB_REPOSITORY: REPO, GITHUB_EVENT_PATH, AII_LEDGER_URL, AII_LEDGER_TOKEN } = process.env;
const ev = JSON.parse(fs.readFileSync(GITHUB_EVENT_PATH, 'utf8'));
const prN = ev.pull_request.number;
const api = async (p, accept = 'application/vnd.github+json') => {
  const r = await fetch(`https://api.github.com${p}`, { headers: { authorization: `Bearer ${GITHUB_TOKEN}`, accept, 'user-agent': 'aii-gate' } });
  if (!r.ok) throw new Error(`${p} -> ${r.status}`);
  return accept.includes('json') ? r.json() : r.text();
};
const patchId = (patch) => {
  const out = execFileSync('git', ['patch-id', '--stable'], { input: patch }).toString().trim();
  return out.split(/\s+/)[0] || null;
};

const pr = await api(`/repos/${REPO}/pulls/${prN}`);
const raw = await api(`/repos/${REPO}/pulls/${prN}/commits?per_page=100`);
const commits = [];
for (const c of raw) {
  const patch = await api(`/repos/${REPO}/commits/${c.sha}`, 'application/vnd.github.patch');
  commits.push({ sha: c.sha, author_email: c.commit.author.email, committer_email: c.commit.committer.email, message: c.commit.message, patch_id: patchId(patch) });
}
const files = (await api(`/repos/${REPO}/pulls/${prN}/files?per_page=100`)).map((f) => f.filename);

// Patch-ids of every commit in recent PRs NOT opened by the app (open or closed).
const outsidePatchIds = new Set();
const others = await api(`/repos/${REPO}/pulls?state=all&per_page=50&sort=updated&direction=desc`);
for (const o of others) {
  if (o.number === prN || o.user.login === BOT_LOGIN) continue;
  for (const c of await api(`/repos/${REPO}/pulls/${o.number}/commits?per_page=100`)) {
    const id = patchId(await api(`/repos/${REPO}/commits/${c.sha}`, 'application/vnd.github.patch'));
    if (id) outsidePatchIds.add(id);
  }
}

let approval = null;
if (AII_LEDGER_URL && AII_LEDGER_TOKEN) {
  const r = await fetch(`${AII_LEDGER_URL}/approved?pr=${prN}&sha=${pr.head.sha}`, { headers: { authorization: `Bearer ${AII_LEDGER_TOKEN}` } });
  if (r.ok) { const j = await r.json(); if (j.approved) approval = { pr: prN, sha: pr.head.sha }; }
}

const d = decide({ pr, commits, files, outsidePatchIds, approval });
console.log(d.summary); (d.why || []).forEach((w) => console.log(' - ' + w));
fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY || '/dev/null', `${d.ok ? '✅' : '⛔'} ${d.summary}\n${(d.why || []).map((w) => `- ${w}`).join('\n')}\n`);
process.exit(d.ok ? 0 : 1);
