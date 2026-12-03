CREATE INDEX CONCURRENTLY IF NOT EXISTS log_alarm_retention_triggered_at_idx
  ON log_alarm (triggered_at)
  WHERE cleared_at IS NOT NULL;
