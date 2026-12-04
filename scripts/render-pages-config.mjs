// Write a deployment config to stdout. Authentication stays with Wrangler.
const [project, ...extra] = process.argv.slice(2);
const { PAGES_KV_NAMESPACE_ID: kv, PAGES_D1_DATABASE_ID: db, PAGES_D1_DATABASE_NAME: dbName } = process.env;
if (extra.length || !/^[a-z0-9][a-z0-9-]{0,57}$/.test(project ?? '')) {
  throw new Error('Supply the Pages project name as the only argument.');
}
if (!/^[a-f0-9]{32}$/i.test(kv ?? '') ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(db ?? '') ||
    !/^[a-zA-Z0-9_-]{1,63}$/.test(dbName ?? '')) {
  throw new Error('Set PAGES_KV_NAMESPACE_ID, PAGES_D1_DATABASE_ID and PAGES_D1_DATABASE_NAME for this deployment.');
}
process.stdout.write(`name = "${project}"
pages_build_output_dir = "./dist"
compatibility_date = "2026-10-01"

[[kv_namespaces]]
binding = "SUBMISSIONS"
id = "${kv}"

[[d1_databases]]
binding = "SUBMISSION_LIMITS"
database_name = "${dbName}"
database_id = "${db}"
`);
