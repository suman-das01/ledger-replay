# Ledger Replay

A local Node.js and SQLite demo of a payment that arrives twice. A client loses its connection after a debit and retries. How does the server know whether to debit the wallet again?

## Run

Use Node.js 24. No dependencies, credentials or external services are required.

```sh
npm test
npm start
```

Open http://127.0.0.1:3000 on the same computer. Node may show a warning about its built-in SQLite module.

1. Pay ₹125 from the simulated ₹1,000 wallet. Check that the wallet shows ₹875.
2. Select **Retry last payment**. The wallet stays at ₹875 and history contains one payment.
3. Select **Pay merchant** again. This creates a new key and a second payment even for the same amount.
4. Reverse the second payment. The wallet returns to ₹875 and all three entries remain visible.

The database persists across restarts. To start fresh, stop the server and move demo.sqlite to a backup folder. The retry button remembers only the most recent payment in the current page session.

## API

GET /api/ledger returns both balances, net movement and history. All amounts are integer paise.
POST /api/transfers requires application/json and an Idempotency-Key header.

```sh
curl -i http://127.0.0.1:3000/api/transfers -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-1' -d '{"amount":12500}'
```

Repeat the request with the same key and body for HTTP 200 and the original ID. A new payment returns 201. A different payload for an existing key returns 409. To reverse payment 1, send {"original":1} using a fresh key. Missing payments return 404 and a second reversal with a different key returns 409.

## Design decisions

- BEGIN IMMEDIATE serializes writes before checking the available balance. A unique key provides a second guard against duplicate inserts.
- A SQL view derives two equal and opposite postings from every transfer. Net movement across both accounts should remain zero.
- A reversal references its payment. A unique constraint prevents a second refund and triggers block edits and deletes through ordinary SQL operations.
- The automated suite uses real HTTP requests with isolated in-memory databases and a temporary database for the restart test. GitHub Actions runs it on pushes and pull requests.

## Scope and credit

This is a single-user simulation with fictional funds. There is no authentication, real payment provider or multi-user isolation. Keep it local. History and balances scan the ledger, which limits scalability.

Concept inspiration: [ankurdotio/backend-ledger](https://github.com/ankurdotio/backend-ledger). Independent implementation written with AI assistance. No upstream code was imported.
