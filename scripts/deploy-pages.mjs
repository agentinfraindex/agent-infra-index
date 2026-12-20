#!/usr/bin/env node
// Build, deploy to Cloudflare Pages, then smoke-test the live site.
//
// Usage:
//   node scripts/deploy-pages.mjs [--skip-build] [--branch main] [--project agent-infra-index]
//                                [--url https://agentinfraindex.com] [--no-smoke]
//                                [--attempts 6] [--delay 3000]
//
// Wrangler discovers Pages Functions in ./functions relative to its working
// directory. Running the deploy from the repository root would upload only the
// static files and silently drop the MCP endpoint, Markdown negotiation and the
// JSON APIs. This script therefore always runs Wrangler with cwd set to <repo>/site.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULT_URL, formatReport, runWithRetries } from './verify-live.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(root, 'site');

export function parseArgs(argv) {
  const options = { skipBuild: false, branch: 'main', project: 'agent-infra-index', url: DEFAULT_URL, smoke: true, attempts: 6, delayMs: 3000 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const [flag, inline] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, undefined];
    const value = () => inline ?? argv[++i];
    if (flag === '--skip-build') options.skipBuild = true;
    else if (flag === '--branch') options.branch = value();
    else if (flag === '--project') options.project = value();
    else if (flag === '--url') options.url = value();
    else if (flag === '--no-smoke') options.smoke = false;
    else if (flag === '--attempts') options.attempts = Number(value());
    else if (flag === '--delay') options.delayMs = Number(value());
    else if (flag === '--help' || flag === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

export function preflight({ rootDir = root, skipBuild = false, exists = fs.existsSync } = {}) {
  const problems = [];
  if (!exists(path.join(rootDir, 'site', 'functions', 'mcp.js'))) problems.push('site/functions/mcp.js is missing; refusing to deploy without Pages Functions.');
  if (!exists(path.join(rootDir, 'site', 'functions', '_middleware.js'))) problems.push('site/functions/_middleware.js is missing; refusing to deploy without Pages Functions.');
  if (skipBuild && !exists(path.join(rootDir, 'site', 'dist', 'index.html'))) problems.push('site/dist is not built; run the build or omit --skip-build.');
  return problems;
}

export function wranglerArgs({ project, branch }) {
  return ['wrangler', 'pages', 'deploy', 'dist', '--project-name', project, '--branch', branch];
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env: process.env });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log('Usage: node scripts/deploy-pages.mjs [--skip-build] [--branch main] [--project agent-infra-index] [--url URL] [--no-smoke] [--attempts N] [--delay MS]');
    return 0;
  }
  const problems = preflight({ skipBuild: options.skipBuild });
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    return 1;
  }
  if (!options.skipBuild) {
    console.log('Building site/ ...');
    const status = run('bun', ['run', 'build'], site);
    if (status !== 0) { console.error('Build failed; nothing deployed.'); return status; }
  }
  if (!fs.existsSync(path.join(site, 'dist', 'index.html'))) {
    console.error('site/dist/index.html is missing after the build; nothing deployed.');
    return 1;
  }
  console.log('Deploying from site/ so Pages Functions are bundled ...');
  const status = run('npx', wranglerArgs(options), site);
  if (status !== 0) { console.error('Deploy failed.'); return status; }
  if (!options.smoke) return 0;
  console.log(`Smoke-testing ${options.url} ...`);
  const report = await runWithRetries(options.url, { attempts: options.attempts, delayMs: options.delayMs, log: console.error });
  console.log(formatReport(report));
  return report.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(code => { process.exitCode = code; }, err => { console.error(err.message); process.exitCode = 1; });
}
