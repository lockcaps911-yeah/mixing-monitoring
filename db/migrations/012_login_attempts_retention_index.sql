CREATE INDEX CONCURRENTLY IF NOT EXISTS app_login_attempts_retention_attempted_at_idx
  ON app_login_attempts (attempted_at);
