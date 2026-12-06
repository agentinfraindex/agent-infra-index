CREATE TABLE inquiry_budgets (
  day INTEGER NOT NULL,
  bucket TEXT NOT NULL,
  used INTEGER NOT NULL CHECK (used >= 0),
  PRIMARY KEY (day, bucket)
) WITHOUT ROWID;

CREATE TABLE inquiry_digest_slots (
  slot INTEGER PRIMARY KEY,
  claim TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('needs_review', 'delivered')),
  created INTEGER NOT NULL
);

CREATE TABLE inquiry_admissions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('provider', 'sponsor')),
  format TEXT NOT NULL CHECK (format IN ('json', 'form')),
  created INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending_kv', 'ready', 'quarantine', 'dismissed')),
  kv_key TEXT UNIQUE NOT NULL,
  payload TEXT,
  website_group TEXT,
  reasons TEXT NOT NULL,
  rule_version INTEGER NOT NULL,
  review_due INTEGER,
  decision TEXT,
  claim TEXT,
  lease_until INTEGER,
  staged_at INTEGER,
  repair_issue TEXT,
  claims INTEGER NOT NULL DEFAULT 0,
  digest_slot INTEGER REFERENCES inquiry_digest_slots(slot)
);

CREATE INDEX inquiry_by_website ON inquiry_admissions(website_group) WHERE website_group IS NOT NULL;
CREATE INDEX inquiry_by_state ON inquiry_admissions(state, created);
CREATE INDEX inquiry_by_review_due ON inquiry_admissions(state, review_due);
CREATE INDEX inquiry_dismissed_bodies ON inquiry_admissions(id) WHERE state = 'dismissed' AND payload IS NOT NULL;
CREATE INDEX inquiry_by_lease ON inquiry_admissions(state, lease_until);
CREATE INDEX inquiry_digest_backlog ON inquiry_admissions(created, id)
  WHERE digest_slot IS NULL AND state IN ('ready', 'quarantine');
CREATE INDEX inquiry_by_slot ON inquiry_admissions(digest_slot) WHERE digest_slot IS NOT NULL;

CREATE TABLE inquiry_fingerprints (
  fingerprint TEXT PRIMARY KEY,
  admission TEXT NOT NULL REFERENCES inquiry_admissions(id),
  expires INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX inquiry_by_admission ON inquiry_fingerprints(admission);
CREATE INDEX inquiry_fingerprint_expiry ON inquiry_fingerprints(expires);
