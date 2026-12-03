import assert from 'node:assert/strict';
import test from 'node:test';
import { GET } from '../app/api/maintenance/retention/route';

test('retention endpoint rejects requests without the configured bearer token', async () => {
  const previousSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-retention-secret';
  try {
    const response = await GET(new Request('http://localhost/api/maintenance/retention', {
      headers: { authorization: 'Bearer invalid-token' },
    }));

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Unauthorized' });
  } finally {
    if (previousSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousSecret;
  }
});
