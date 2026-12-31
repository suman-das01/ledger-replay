import test from 'node:test';
import assert from 'node:assert/strict';
import {client} from './test-support/client.mjs';

test('allow a rejected debit to succeed after funds return', async t => {
  const {send, ledger} = await client(t);
  const {id} = await (await send('all', {amount: 100000})).json();
  assert.equal((await send('next', {amount: 1})).status, 409);
  await send('refund', {original: id});
  assert.equal((await send('next', {amount: 1})).status, 201);
  assert.equal((await ledger()).wallet, 99999);
});
