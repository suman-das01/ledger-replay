import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), {status});
}

export function app(path = ':memory:') {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL,
      amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 100000),
      original INTEGER UNIQUE REFERENCES transfers(id),
      created TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE VIEW IF NOT EXISTS entries AS
      SELECT id, 'wallet' AS account, iif(original IS NULL,-amount,amount) AS delta FROM transfers
      UNION ALL
      SELECT id, 'merchant', iif(original IS NULL,amount,-amount) FROM transfers;
    CREATE TRIGGER IF NOT EXISTS immutable BEFORE UPDATE ON transfers
      BEGIN SELECT RAISE(ABORT,'append only'); END;
    CREATE TRIGGER IF NOT EXISTS permanent BEFORE DELETE ON transfers
      BEGIN SELECT RAISE(ABORT,'append only'); END;
  `);
  const snapshot = () => db.prepare(`
    SELECT 100000 + coalesce(sum(delta) FILTER (WHERE account='wallet'),0) AS wallet,
      coalesce(sum(delta) FILTER (WHERE account='merchant'),0) AS merchant,
      coalesce(sum(delta),0) AS net FROM entries`).get();

  function post(token, body) {
    check(typeof token === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(token),'Provide an Idempotency-Key');
    check(body && typeof body === 'object' && Object.keys(body).length === 1,'Send amount or original');
    const reversal = Object.hasOwn(body,'original');
    const value = reversal ? body.original : body.amount;
    check(Number.isSafeInteger(value) && value > 0,'Expected a positive integer');
    db.exec('BEGIN IMMEDIATE');
    try {
      const prior = db.prepare('SELECT * FROM transfers WHERE token=?').get(token);
      if (prior) {
        check(reversal ? prior.original === value : prior.original === null && prior.amount === value,
          'Key already used for another request',409);
        db.exec('COMMIT');
        return [200,{id:prior.id,replayed:true}];
      }
      let amount = value;
      if (reversal) {
        const source = db.prepare('SELECT amount FROM transfers WHERE id=? AND original IS NULL').get(value);
        check(source,'Payment not found',404);
        check(!db.prepare('SELECT id FROM transfers WHERE original=?').get(value),'Already reversed',409);
        amount = source.amount;
      } else check(amount <= snapshot().wallet,'Insufficient funds',409);
      const result = db.prepare('INSERT INTO transfers(token,amount,original) VALUES(?,?,?)')
        .run(token,amount,reversal ? value : null);
      db.exec('COMMIT');
      return [201,{id:result.lastInsertRowid,replayed:false}];
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const server = createServer(async (req,res) => {
    function send(code,data,type='application/json') {
      res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});
      res.end(typeof data === 'string' ? data : JSON.stringify(data));
    }
    try {
      if (req.method === 'GET' && req.url === '/')
        return send(200,readFileSync(new URL('index.html',import.meta.url),'utf8'),'text/html; charset=utf-8');
      if (req.method === 'GET' && req.url === '/api/ledger')
        return send(200,{...snapshot(),history:db.prepare('SELECT id,amount,original,created FROM transfers ORDER BY id DESC').all()});
      check(req.method === 'POST' && req.url === '/api/transfers','Unknown route',404);
      check(req.headers['content-type'] === 'application/json','Expected application/json',415);
      let data = '';
      for await (const chunk of req) {
        data += chunk;
        check(data.length <= 2048,'Request too large',413);
      }
      let body;
      try {body=JSON.parse(data)} catch {check(false,'Invalid JSON')}
      send(...post(req.headers['idempotency-key'],body));
    } catch (e) {
      send(e.status || 500,{error:e.status ? e.message : 'Storage error'});
    }
  });
  server.on('close',()=>db.close());
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  app('demo.sqlite').listen(3000,'127.0.0.1',()=>console.log('Open http://127.0.0.1:3000'));
