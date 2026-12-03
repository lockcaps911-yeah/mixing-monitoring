-- Run this file outside a transaction; concurrent index builds keep writes available.
CREATE INDEX CONCURRENTLY IF NOT EXISTS parameter_readings_retention_recorded_at_idx
  ON parameter_readings (recorded_at);
