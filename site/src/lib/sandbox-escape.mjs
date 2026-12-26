import fs from 'node:fs';
import { repositoryRoot } from './repository-root.mjs';
const retained = JSON.parse(fs.readFileSync(new URL('data/candidate/2026-12-04-sandbox-escape/reviewed.json', repositoryRoot), 'utf8'));
export const sandboxEscape = Object.freeze({title:retained.title, url:retained.url, updated:retained.updated});
export function sandboxEscapeDataset() { return structuredClone(retained); }
