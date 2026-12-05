// Pure decision logic for the aii-approval check. No network, no secrets.
export const BOT_LOGIN = 'agent-infra-index[bot]';
export const BOT_EMAIL = '365122332+agent-infra-index[bot]@users.noreply.github.com';
// Changes here can weaken CI or this gate, so they always need a private per-SHA approval.
export const PROTECTED = [/^\.github\//, /^\.gitleaks\.toml$/, /^scripts\/check-public\.(sh|allow)$/, /^CODEOWNERS$/];

export function decide({ pr, commits, files, outsidePatchIds = new Set(), approval = null }) {
  const why = [];
  const headSha = pr.head.sha;
  const sameRepo = pr.head.repo && pr.head.repo.full_name === pr.base.repo.full_name;
  if (!sameRepo) why.push('head branch is on a fork');
  if (pr.user.login !== BOT_LOGIN) why.push('PR not opened by the AII app');
  for (const c of commits) {
    const s = c.sha.slice(0, 7);
    if (c.author_email !== BOT_EMAIL) why.push(`${s}: author is not the AII app`);
    if (c.committer_email !== BOT_EMAIL) why.push(`${s}: committer is not the AII app`);
    if (/^co-authored-by:/im.test(c.message)) why.push(`${s}: has a co-author line`);
    if (c.patch_id && outsidePatchIds.has(c.patch_id)) why.push(`${s}: same change as an outside PR`);
  }
  const touched = files.filter((f) => PROTECTED.some((re) => re.test(f)));
  if (touched.length) why.push(`touches protected paths: ${touched.join(', ')}`);
  if (commits.length === 0) why.push('no commits');

  if (why.length === 0) return { ok: true, path: 'internal', summary: `internal AII change at ${headSha.slice(0, 7)}` };
  if (approval && approval.sha === headSha && approval.pr === pr.number)
    return { ok: true, path: 'approved', summary: `approved for ${headSha.slice(0, 7)}` };
  return { ok: false, path: 'blocked', summary: `needs private approval for ${headSha.slice(0, 7)}`, why };
}
