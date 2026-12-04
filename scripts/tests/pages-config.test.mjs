import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../render-pages-config.mjs', import.meta.url));
const fixture = {
  PAGES_KV_NAMESPACE_ID: '0'.repeat(32),
  PAGES_D1_DATABASE_ID: ['0'.repeat(8), '0000', '0000', '0000', '0'.repeat(12)].join('-'),
  PAGES_D1_DATABASE_NAME: 'example-db',
};
const render = (project, env) => spawnSync(process.execPath, [script, project], { env, encoding: 'utf8' });

test('renders the expected Pages bindings', () => {
  const result = render('example-site', fixture);
  assert.equal(result.status, 0);
  for (const expected of ['name = "example-site"', 'binding = "SUBMISSIONS"', 'binding = "SUBMISSION_LIMITS"',
    ...Object.values(fixture)]) assert.ok(result.stdout.includes(expected));
});

test('invalid or incomplete inputs produce no configuration', () => {
  for (const [project, env] of [['Bad/project', fixture], ['example-site', {}],
    ['example-site', { ...fixture, PAGES_D1_DATABASE_NAME: 'bad"name' }]]) {
    const result = render(project, env);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
});
