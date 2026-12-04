import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export const METHOD = 'web-data-offline-proposal-v1';
const OUTCOMES = new Set(['unsupported', 'reference_failure', 'harness_failure', 'provider_failure', 'timeout', 'budget_stop', 'cleanup_failure']);
const normalize = value => typeof value === 'string' ? value.normalize('NFC').replace(/\s+/gu, ' ').trim() : value;

export function verifyCorpus(root) {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
  if (manifest.corpus_version !== 'web-data-owned-v1' || manifest.files.length !== 15) throw Error('corpus_mismatch');
  const seen = new Set();
  for (const file of manifest.files) {
    if (typeof file.path !== 'string' || file.path.startsWith('/') || file.path.split('/').includes('..') || seen.has(file.path)) throw Error('corpus_path');
    seen.add(file.path);
    const bytes = fs.readFileSync(path.join(root, file.path));
    if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw Error('corpus_mismatch');
  }
  return JSON.parse(fs.readFileSync(path.join(root, 'answer-key.json')));
}

export function grade(submission, key, { method = METHOD, mode } = {}) {
  const ungraded = outcome => ({ outcome, success: false, correct: null, omitted: null, incorrect: null,
    invented: null, provenance_failures: null, known_value_recall: null, correct_absence: null, provenance_pass_fraction: null });
  if (method !== METHOD || key.method !== METHOD) return ungraded('harness_failure');
  if (OUTCOMES.has(submission?.outcome)) return ungraded(submission.outcome);
  const expected = key.records.find(r => r.id === submission?.record_id);
  if (!expected || (mode && mode !== expected.mode) || !submission.facts || !submission.provenance) return ungraded('harness_failure');
  const result = { outcome: 'graded', correct: 0, omitted: 0, incorrect: 0, invented: 0, provenance_failures: 0 };
  let known = 0, knownCorrect = 0, absence = 0, nonnull = 0;
  for (const [field, answer] of Object.entries(expected.facts)) {
    const value = submission.facts[field];
    if (answer !== null) known++;
    if (!Object.hasOwn(submission.facts, field) || (value === null && answer !== null)) result.omitted++;
    else if (typeof value === typeof answer && normalize(value) === normalize(answer)) {
      result.correct++; if (answer === null) absence++; else knownCorrect++;
    } else if (answer === null) result.invented++;
    else result.incorrect++;
  }
  for (const [field, value] of Object.entries(submission.facts)) {
    if (!Object.hasOwn(expected.facts, field)) result.invented++;
    if (value === null) continue;
    nonnull++;
    const citation = submission.provenance[field], answerCitation = expected.provenance[field];
    if (!citation || !answerCitation || citation.url !== answerCitation.url || normalize(citation.quote) !== normalize(answerCitation.quote)) result.provenance_failures++;
  }
  return { ...result, success: result.correct === expected.required_fields.length && result.invented === 0 && result.provenance_failures === 0,
    known_value_recall: known ? knownCorrect / known : null, correct_absence: absence,
    provenance_pass_fraction: nonnull ? (nonnull - result.provenance_failures) / nonnull : null };
}
