# Retake

Fans crowdfund redos ("retakes") of badly animated anime scenes. Requesters link the scene, backers pledge into escrow, professional AI creators bid, the requester appoints the best bid, and escrow releases to the creator (minus a platform fee) when the delivery is accepted.

This is an MVP. **No real money moves** (mock payment provider) and **no video model is called**; the model name ("Clean 4.5") is a display label set by env.

## Run

```bash
npm install
npm run dev          # http://localhost:3000, hot reload
# or
npm run build && npm start
npm test             # money, escrow, bidding and seed tests (vitest)
npm run typecheck
npm run reset        # delete the SQLite file; demo data reseeds on next request
```

Node 22.5+ is required (uses the built-in `node:sqlite`). Demo accounts are one click away on `/login` (password `retake-demo`): fans `mika`, `ren`, `jules`, `tomo`, `ada`; creators `kurohane`, `studiohoshi`, `framebender`, `lumencuts`, `nightdraft`; admin `admin`.

## The flow

1. **Request** (`/requests/new`): anime title, episode, timestamp, link to the source clip, optional reference links, what is wrong, what the retake should look like, funding goal, deadline. Links only; no video is uploaded or hosted.
2. **Pledge**: any signed-in user. Each pledge is a provider *hold*, recorded in the ledger. Pledges stay open while funding and in production.
3. **Bid**: creators (any account with creator mode on) bid price, turnaround, pitch and an optional style test frame link. One bid per creator per request, editable until a winner is picked. Backers of the request can upvote bids.
4. **Rank and appoint**: bids show a 0–100 score (rating 45%, track record 30%, price fit vs. goal 25%; unrated newcomers get a neutral 3.5★ prior). The requester picks; a bid can only be appointed when escrow covers its price.
5. **Deliver**: the appointed creator submits a link to the finished retake. Before/after shows side by side with a wipe compare.
6. **Accept or dispute**: if the requester does neither within `AUTO_ACCEPT_DAYS` (default 3) of delivery, the delivery auto-accepts. Accepting captures every held pledge, books the platform fee and pays the creator the rest, updates their rating, job count and portfolio. A dispute freezes funds until an admin releases or refunds.
7. **Refunds**: if nothing is delivered by the deadline, every held pledge is refunded. The sweep (on page load, plus a button on `/admin`) also runs auto-accepts. Takedowns also refund.
8. **Report / takedown**: every request links to `/requests/:id/report`; admins act on reports at `/admin`.

## Code map

| Path | What |
| --- | --- |
| `lib/market.ts` | All state transitions: requests, pledges, bids, votes, appointment, delivery, settlement, disputes, refunds, takedowns |
| `lib/money.ts` | Integer-cent helpers and the fee split |
| `lib/scoring.ts` | Bid score and ranking |
| `lib/payments/` | `PaymentProvider` interface, `MockPaymentProvider`, `StripeConnectProvider` stub with the intended API mapping |
| `lib/config.ts` | Every tunable (fee, minimums, score weights, model label, provider) read from env |
| `lib/db.ts`, `lib/seed.ts` | SQLite schema and demo data (fictional titles, procedural art, `example.com` links) |
| `app/` | Next.js App Router pages and server actions (`lib/actions.ts`) |
| `tests/` | Vitest suites for money, scoring, the full escrow lifecycle and the seed |

## Money rules

- Amounts are integer cents end to end. `splitPayout` rounds the fee to the nearest cent and gives the creator the remainder, so fee + payout always equals the captured total.
- The creator receives everything pledged (including pledges made after appointment) minus the fee, not just their bid price; the bid price is the floor escrow must reach before they can be appointed.
- Settlement takes a status lock (`settling`) so a double-submitted accept pays out once.

## Before a real launch

See the launch blockers list in the PR description / Captain report: Stripe Connect setup and keys, card-hold expiry, KYC for creators, model access terms, DMCA agent registration and a counter-notice flow, and moving off a single SQLite file.
