import test from 'node:test';
import assert from 'node:assert/strict';
import {client} from './test-support/client.mjs';

test('preserve balances across mixed debits and partial history reversal', async t => {
  const {send, ledger} = await client(t);
  for (const amount of [1, 99, 2000]) await send('p' + amount, {amount});
  const middle = (await ledger()).history[1];
  await send('undo', {original: middle.id});
  const {wallet, merchant, net} = await ledger();
  assert.deepEqual([wallet, merchant, net], [97999, 2001, 0]);
});
