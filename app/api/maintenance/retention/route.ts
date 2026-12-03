import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { PoolClient } from 'pg';
import { pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const LOCK_ID = '5734921309182';
const BATCH_SIZE = 1000;
const MAX_BATCHES_PER_TABLE = 20;

const RETENTION_TABLES = [
  { table: 'parameter_readings', timestamp: 'recorded_at', extraWhere: '' },
  { table: 'log_alarm', timestamp: 'triggered_at', extraWhere: 'AND cleared_at IS NOT NULL' },
  { table: 'app_audit_logs', timestamp: 'created_at', extraWhere: '' },
  { table: 'app_login_attempts', timestamp: 'attempted_at', extraWhere: '' },
  {
    table: 'app_sessions',
    timestamp: 'created_at',
    extraWhere: 'AND expires_at <= CURRENT_TIMESTAMP',
  },
] as const;

function isAuthorized(request: Request, secret: string): boolean {
  const authorization = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  const providedBuffer = Buffer.from(authorization);
  const expectedBuffer = Buffer.from(expected);
  return providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error('[data-retention] CRON_SECRET is not configured');
    return NextResponse.json({ error: 'Maintenance job is not configured' }, { status: 503 });
  }
  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = new Date();
  console.info('[data-retention] started', { startedAt: startedAt.toISOString() });

  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const lockResult = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock($1::bigint) AS locked',
      [LOCK_ID],
    );
    if (!lockResult.rows[0]?.locked) {
      console.info('[data-retention] skipped; another run holds the advisory lock');
      return NextResponse.json({ status: 'already_running' });
    }

    const results: {
      table: string;
      deleted: number;
      batches: number;
      status: 'complete' | 'batch_limit_reached' | 'failed';
      error?: string;
    }[] = [];

    for (const target of RETENTION_TABLES) {
      let deleted = 0;
      let batches = 0;
      let status: 'complete' | 'batch_limit_reached' | 'failed' = 'complete';
      let errorMessage: string | undefined;

      try {
        while (batches < MAX_BATCHES_PER_TABLE) {
          const result = await client.query(
            `WITH expired_batch AS (
               SELECT ctid
                 FROM ${target.table}
                WHERE ${target.timestamp} < CURRENT_TIMESTAMP - INTERVAL '12 months'
                  ${target.extraWhere}
                ORDER BY ${target.timestamp}
                LIMIT $1
                FOR UPDATE SKIP LOCKED
             )
             DELETE FROM ${target.table} AS expired
              USING expired_batch
              WHERE expired.ctid = expired_batch.ctid`,
            [BATCH_SIZE],
          );
          const batchDeleted = result.rowCount ?? 0;
          deleted += batchDeleted;
          batches += 1;
          if (batchDeleted < BATCH_SIZE) break;
        }
        if (batches === MAX_BATCHES_PER_TABLE) status = 'batch_limit_reached';
      } catch (error) {
        status = 'failed';
        errorMessage = error instanceof Error ? error.message : String(error);
      }

      const tableResult = { table: target.table, deleted, batches, status, ...(errorMessage ? { error: errorMessage } : {}) };
      results.push(tableResult);
      if (status === 'failed') {
        console.error('[data-retention] table failed', tableResult);
      } else {
        console.info('[data-retention] table completed', tableResult);
      }
    }

    const completedAt = new Date();
    const failed = results.some((result) => result.status === 'failed');
    console.info('[data-retention] finished', {
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
      durationMs: completedAt.getTime() - startedAt.getTime(),
      status: failed ? 'partial_failure' : 'success',
    });
    return NextResponse.json(
      { status: failed ? 'partial_failure' : 'success', startedAt: startedAt.toISOString(), completedAt: completedAt.toISOString(), results },
      { status: failed ? 500 : 200 },
    );
  } catch (error) {
    console.error('[data-retention] execution failed', {
      startedAt: startedAt.toISOString(),
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json({ error: 'Retention job failed' }, { status: 500 });
  } finally {
    if (client) {
      try {
        await client.query('SELECT pg_advisory_unlock($1::bigint)', [LOCK_ID]);
      } catch (error) {
        console.error('[data-retention] failed to release advisory lock', error);
      }
      client.release();
    }
  }
}
