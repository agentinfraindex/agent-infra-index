// Pure decision logic for the aii-approval and aii-privacy statuses. No network, no secrets,
// and no personal identifiers: the privacy verdict comes from the private ledger service.
export const BOT_LOGIN = 'agent-infra-index[bot]';
export const BOT_EMAIL_RE = /^\d+\+agent-infra-index\[bot\]@users\.noreply\.github\.com$/;
// Changes here can weaken CI or this gate, so they always need a private approval.
export const PROTECTED = [/^\.github\//, /^\.gitleaks\.toml$/, /^scripts\/check-public\.(sh|allow)$/, /^CODEOWNERS$/];
export const LIMITS = { commits: 1000, files: 5000 };
const short = (s) => String(s || '').slice(0, 7);

// Why a revision is not eligible for the internal (no-review) path. Empty list = eligible.
export function internalBlockers({ repo, prUser, headRepo, commits, files, complete }) {
  const why = [];
  if (!complete) why.push('change could not be read completely');
  if (headRepo !== repo) why.push('branch is on a fork');
  if (prUser !== BOT_LOGIN) why.push('PR not opened by the AII app');
  if (!commits.length) why.push('no commits');
  if (commits.length > LIMITS.commits) why.push('too many commits to verify');
  if (files.length > LIMITS.files) why.push('too many files to verify');
  for (const c of commits) {
    if (!BOT_EMAIL_RE.test(c.authorEmail)) why.push(`${short(c.sha)}: author is not the AII app`);
    if (!BOT_EMAIL_RE.test(c.committerEmail)) why.push(`${short(c.sha)}: committer is not the AII app`);
    if (c.coAuthors.length) why.push(`${short(c.sha)}: has a co-author line`);
  }
  const touched = files.filter((f) => PROTECTED.some((re) => re.test(f)));
  if (touched.length) why.push(`touches protected paths (${touched.length})`);
  return why;
}

// facts: { sha, tree, headAtEnd, complete, blockers, ledger: null | { privacyClean, recordTree, approvedSha } }
// An incomplete read is a hard privacy failure: nothing was screened, and no approval can clear it.
// Returns two independent statuses for the pinned sha. Approval never affects privacy.
export function decide({ sha, tree, headAtEnd, complete, blockers, ledger }) {
  if (!sha || headAtEnd !== sha) {
    const d = { state: 'error', description: 'PR head moved during the check; it will rerun' };
    return { privacy: d, approval: d };
  }
  const privacy = complete !== true
    ? { state: 'failure', description: 'commit metadata could not be read completely' }
    : !ledger || typeof ledger.privacyClean !== 'boolean'
    ? { state: 'failure', description: 'privacy check unavailable' }
    : ledger.privacyClean
      ? { state: 'success', description: 'no personal identifiers in commit metadata' }
      : { state: 'failure', description: 'personal identifier found in commit metadata' };
  let approval;
  if (!ledger) approval = { state: 'failure', description: `approval service unavailable for ${short(sha)}` };
  else if (blockers.length === 0 && tree && ledger.recordTree === tree)
    approval = { state: 'success', description: `internal AII change ${short(sha)}` };
  else if (ledger.approvedSha === sha)
    approval = { state: 'success', description: `privately approved for ${short(sha)}` };
  else approval = { state: 'failure', description: `waiting for private approval of ${short(sha)}` };
  return { privacy, approval };
}

// Parse `git log --format=%H%x00%ae%x00%ce%x00%B%x1e` output.
export function parseLog(out) {
  return out.split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
    const [sha, authorEmail, committerEmail, body = ''] = r.split('\x00');
    const coAuthors = [...body.matchAll(/^co-authored-by:\s*(.+)$/gim)].map((m) => m[1].trim());
    return { sha, authorEmail, committerEmail, coAuthors, message: body };
  });
}
