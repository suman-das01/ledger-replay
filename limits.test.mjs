import test from 'node:test';
import assert from 'node:assert/strict';
import {client} from './test-support/client.mjs';

test('enforce the 80 character idempotency key boundary', async t => {
  const {send} = await client(t);
  for (const size of [81, 80, 1]) {
    const res = await send('x'.repeat(size), {amount: 1});
    assert.equal(res.status, size > 80 ? 400 : 201);
  }
});
