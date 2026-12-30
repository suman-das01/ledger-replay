import test from 'node:test';
import assert from 'node:assert/strict';
import {app} from './server.js';

async function setup(t) {
  const s=app();
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));
  t.after(()=>s.close());
  const url='http://127.0.0.1:'+s.address().port+'/api/';
  return {
    get: async()=> (await fetch(url+'ledger')).json(),
    post: async(key,body)=>{
      const r=await fetch(url+'transfers',{method:'POST',headers:{'Idempotency-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
      return r.status;
    }
  };
}

test('20 concurrent deliveries create a single transfer',async t=>{
  const {post,get}=await setup(t);
  const statuses=await Promise.all(Array.from({length:20},()=>post('pay',{amount:2500})));
  assert.equal(statuses.filter(x=>x===201).length,1);
  assert.equal(statuses.filter(x=>x===200).length,19);
  const state=await get();
  assert.deepEqual([state.history.length,state.wallet,state.merchant,state.net],[1,97500,2500,0]);
});
test('conflicting payload is rejected',async t=>{
  const {post}=await setup(t);
  await post('x',{amount:10});
  assert.equal(await post('x',{amount:20}),409);
  assert.equal(await post('x',{original:1}),409);
});
test('a reversal is recorded exactly once',async t=>{
  const {post,get}=await setup(t);
  await post('x',{amount:100000});
  assert.equal(await post('refund',{original:1}),201);
  assert.equal(await post('refund',{original:1}),200);
  assert.equal(await post('again',{original:1}),409);
  assert.equal(await post('undo',{original:2}),404);
  const state=await get();
  assert.deepEqual([state.history.length,state.wallet,state.merchant],[2,100000,0]);
});
test('invalid input does not change history',async t=>{
  const {post,get}=await setup(t);
  for(const amount of [0,-1,0.1,'1',null,9007199254740992])
    assert.equal(await post('x',{amount}),400);
  assert.equal(await post('',{amount:1}),400);
  assert.equal((await get()).history.length,0);
});
test('competing debits cannot overdraw wallet',async t=>{
  const {post,get}=await setup(t);
  const results=await Promise.all(['a','b'].map(k=>post(k,{amount:70000})));
  assert.deepEqual(results.sort(),[201,409]);
  assert.equal((await get()).wallet,30000);
});

import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('a retry after restart keeps the original balance and transaction',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ledger-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  for(const expected of [201,200]){
    const server=app(join(dir,'test.sqlite'));
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    try {
      const url='http://127.0.0.1:'+server.address().port;
      const res=await fetch(url+'/api/transfers',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'restart'},
        body:JSON.stringify({amount:12500})
      });
      assert.equal(res.status,expected);
      const state=await (await fetch(url+'/api/ledger')).json();
      assert.deepEqual([state.wallet,state.history.length],[87500,1]);
    } finally {
      await new Promise(resolve=>server.close(resolve));
    }
  }
});
