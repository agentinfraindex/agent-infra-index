import { claimPresentation } from './claims.mjs';
// Include an explicit evidence warning in copied instructions, even when the UI is collapsed.
export function agentInstructions(provider, context = {}, now = new Date()) {
  const claim = provider.claims.agent_instructions;
  const view = claimPresentation(claim, { ...context, now });
  const status = view.current ? `Documentation reviewed ${view.date}. Recheck due ${claim.review_after} (UTC).` : `${view.label}. ${view.date ? `Last documentation review: ${view.date}.` : 'Documentation has not been confirmed yet.'} Re-read current official documentation before acting.`;
  // The list of sources below the guide is outside the clipboard selection.
  const sources = claim.evidence?.sources ?? [];
  const citation = sources.length && !sources.some(source => claim.value.includes(source.url))
    ? `\n\nOfficial documentation · ${sources[0].url}` : '';
  return `# ${provider.name}: agent instructions\n\n${status}\n\n${claim.value}${citation}\n`;
}
