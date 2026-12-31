import {app} from '../server.js';
import {once} from 'node:events';

export async function client(t) {
  const server = app();
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  return {
    ledger: async () => (await fetch(base + 'ledger')).json(),
    send: (key, body, type = 'application/json') => fetch(base + 'transfers', {
      method: 'POST',
      headers: {'Content-Type': type, 'Idempotency-Key': key},
      body: typeof body === 'string' ? body : JSON.stringify(body)
    })
  };
}
