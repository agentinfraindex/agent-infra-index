import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export const day = 86400000;
export const verified = { allowed: true, verified: true, reason: 'verified' };
export const address = (local, domain = 'example.com') => [local, domain].join('@');

export function provider(name = 'Example') {
  return { kind: 'provider', format: 'form', fields: { name, website: 'https://example.com', category: 'inbox' } };
}

export function jsonProvider(name) {
  const inquiry = provider(name);
  return { ...inquiry, format: 'json', fields: { ...inquiry.fields, email: address('contact'),
    docs_url: 'https://example.com/docs', pricing_url: 'https://example.com/pricing', submitter_role: 'authorized_by_user' } };
}

export function sponsor(company = 'Example') {
  return { kind: 'sponsor', format: 'form', fields: { company, email: address('contact'), offering: 'newsletter' } };
}

export function fixture(t, limits = {}) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  for (const file of ['0001_submission_limits', '0002_inquiry_admission']) {
    sql.exec(readFileSync(new URL('../../../site/migrations/' + file + '.sql', import.meta.url), 'utf8'));
  }
  function prepare(query, args = []) {
    const statement = sql.prepare(query);
    return {
      bind: (...values) => prepare(query, values),
      first: () => statement.get(...args) ?? null,
      run: () => ({ meta: statement.run(...args) }),
      execute: () => statement.columns().length ? { results: statement.all(...args) } : { meta: statement.run(...args) },
    };
  }
  const db = { prepare, batch(statements) {
    sql.exec('BEGIN');
    try {
      const results = statements.map(stmt => stmt.execute());
      sql.exec('COMMIT');
      return results;
    } catch (error) {
      sql.exec('ROLLBACK');
      throw error;
    }
  } };
  const values = new Map();
  const puts = [];
  const kv = { get: key => values.get(key) ?? null, put(key, value) {
    puts.push(key);
    values.set(key, value);
  } };
  return { db, sql, kv, puts, values, now: 10 * day, limits, hmacKey: crypto.randomUUID() };
}
