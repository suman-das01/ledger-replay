import test from 'node:test';
import assert from 'node:assert/strict';
import {client} from './test-support/client.mjs';

test('reject malformed JSON and unsupported media before writing', async t => {
  const {send, ledger} = await client(t);
  assert.equal((await send('a', '{')).status, 400);
  assert.equal((await send('b', {amount: 10}, 'text/plain')).status, 415);
  assert.deepEqual((await ledger()).history, []);
});
