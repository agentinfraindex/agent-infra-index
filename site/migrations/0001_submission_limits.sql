CREATE TABLE submission_limits (
  window INTEGER NOT NULL,
  client TEXT NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (window, client)
) WITHOUT ROWID;
