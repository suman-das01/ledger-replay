import test from 'node:test';
import assert from 'node:assert/strict';
import {client} from './test-support/client.mjs';

test('prevent reversal of a reversal', async t => {
  const {send, ledger} = await client(t);
  const payment = await (await send('pay', {amount: 42})).json();
  const refund = await (await send('undo', {original: payment.id})).json();
  assert.equal((await send('again', {original: refund.id})).status, 404);
  assert.equal((await ledger()).history.length, 2);
});
