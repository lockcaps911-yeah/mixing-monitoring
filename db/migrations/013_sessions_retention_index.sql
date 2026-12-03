CREATE INDEX CONCURRENTLY IF NOT EXISTS app_sessions_retention_created_at_idx
  ON app_sessions (created_at);
