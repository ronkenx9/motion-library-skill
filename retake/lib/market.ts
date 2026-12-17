import { config } from "./config";
import { all, one, run, tx } from "./db";
import { splitPayout } from "./money";
import { payments } from "./payments";

export class MarketError extends Error {}

export type RequestStatus = "funding" | "in_production" | "delivered" | "disputed" | "settling" | "completed" | "refunded" | "taken_down";

type RequestRow = {
  id: number;
  requester_id: number;
  status: RequestStatus;
  goal_cents: number;
  deadline: string;
  winner_bid_id: number | null;
  anime_title: string;
  headline: string;
  hue: number;
  source_url: string;
};

type UserRow = { id: number; is_creator: number; is_admin: number };

const IMAGE_RE = /\.(png|jpe?g|gif|webp|avif)(\?.*)?$/i;

function fail(message: string): never {
  throw new MarketError(message);
}

function nowIso(now = new Date()) {
  return now.toISOString();
}

export function deadlineEnd(deadline: string) {
  return new Date(`${deadline}T23:59:59.999Z`);
}

export function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isPastDeadline(deadline: string, now = new Date()) {
  return deadlineEnd(deadline).getTime() < now.getTime();
}

export function isHttpUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function getUser(userId: number) {
  return one<UserRow>("SELECT id, is_creator, is_admin FROM users WHERE id = ?", userId) ?? fail("Sign in first.");
}

function getRequest(requestId: number) {
  return one<RequestRow>("SELECT * FROM requests WHERE id = ?", requestId) ?? fail("That request does not exist.");
}

export function heldTotal(requestId: number) {
  return one<{ total: number }>("SELECT COALESCE(SUM(amount_cents), 0) AS total FROM pledges WHERE request_id = ? AND status = 'held'", requestId)!.total;
}

function ledger(entry: { requestId: number | null; userId: number | null; kind: string; amountCents: number; ref: string; memo?: string }) {
  run(
    "INSERT INTO ledger (request_id, user_id, kind, amount_cents, provider, provider_ref, memo) VALUES (?, ?, ?, ?, ?, ?, ?)",
    entry.requestId,
    entry.userId,
    entry.kind,
    entry.amountCents,
    payments().name,
    entry.ref,
    entry.memo ?? "",
  );
}

export type NewRequestInput = {
  headline: string;
  animeTitle: string;
  episode: string;
  timestamp: string;
  sourceUrl: string;
  problem: string;
  vision: string;
  goalCents: number | null;
  deadline: string;
  references: string[];
};

export function createRequest(userId: number, input: NewRequestInput, now = new Date()) {
  getUser(userId);
  const text = (v: string, label: string, max = 4000) => {
    const t = (v ?? "").trim();
    if (!t) fail(`${label} is required.`);
    if (t.length > max) fail(`${label} is too long.`);
    return t;
  };
  const headline = text(input.headline, "Headline", 120);
  const animeTitle = text(input.animeTitle, "Anime title", 120);
  const episode = text(input.episode, "Episode", 40);
  const timestamp = text(input.timestamp, "Timestamp", 40);
  const sourceUrl = text(input.sourceUrl, "Source clip link", 500);
  if (!isHttpUrl(sourceUrl)) fail("Source clip must be a http(s) link. Link to the clip; do not upload it.");
  const problem = text(input.problem, "What is wrong");
  const vision = text(input.vision, "What the redo should look like");
  if (!input.goalCents || input.goalCents < config.minGoalCents) fail(`Funding goal must be at least $${config.minGoalCents / 100}.`);
  if (!isValidDate(input.deadline)) fail("Pick a valid deadline date.");
  if (isPastDeadline(input.deadline, now) || deadlineEnd(input.deadline).getTime() - now.getTime() < 86400000) fail("Deadline must be at least a day away.");
  const refs = input.references.map((r) => r.trim()).filter(Boolean);
  if (refs.length > 8) fail("Up to 8 reference links.");
  for (const r of refs) if (!isHttpUrl(r)) fail(`Reference "${r}" is not a http(s) link.`);
  const hue = Math.floor(Math.random() * 360);
  return tx(() => {
    const { id } = run(
      `INSERT INTO requests (requester_id, headline, anime_title, episode, timestamp, source_url, problem, vision, goal_cents, deadline, hue, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      userId, headline, animeTitle, episode, timestamp, sourceUrl, problem, vision, input.goalCents!, input.deadline, hue, nowIso(now),
    );
    for (const url of refs) run("INSERT INTO reference_links (request_id, url, kind) VALUES (?, ?, ?)", id, url, IMAGE_RE.test(url) ? "image" : "link");
    return id;
  });
}

export async function pledge(userId: number, requestId: number, amountCents: number | null, now = new Date()) {
  getUser(userId);
  const req = getRequest(requestId);
  if (req.status !== "funding" && req.status !== "in_production") fail("This request is no longer taking pledges.");
  if (isPastDeadline(req.deadline, now)) fail("This request's deadline has passed.");
  if (!amountCents || !Number.isInteger(amountCents) || amountCents < config.minPledgeCents) fail(`Minimum pledge is $${config.minPledgeCents / 100}.`);
  if (amountCents > 1_000_000) fail("Pledges are capped at $10,000.");
  const { ref } = await payments().holdPledge({ amountCents, backerId: userId, requestId });
  return tx(() => {
    const { id } = run(
      "INSERT INTO pledges (request_id, backer_id, amount_cents, status, provider, provider_ref, created_at) VALUES (?, ?, ?, 'held', ?, ?, ?)",
      requestId, userId, amountCents, payments().name, ref, nowIso(now),
    );
    ledger({ requestId, userId, kind: "hold", amountCents, ref, memo: `Pledge #${id} held in escrow` });
    return id;
  });
}

export type BidInput = { priceCents: number | null; turnaroundDays: number; pitch: string; testFrameUrl?: string };

export function placeBid(userId: number, requestId: number, input: BidInput, now = new Date()) {
  const user = getUser(userId);
  if (!user.is_creator) fail("Turn on your creator profile to bid.");
  const req = getRequest(requestId);
  if (req.status !== "funding") fail("Bidding is closed on this request.");
  if (isPastDeadline(req.deadline, now)) fail("This request's deadline has passed.");
  if (req.requester_id === userId) fail("You cannot bid on your own request.");
  if (!input.priceCents || input.priceCents < 100) fail("Bid at least $1.");
  if (!Number.isInteger(input.turnaroundDays) || input.turnaroundDays < 1 || input.turnaroundDays > 90) fail("Turnaround must be 1 to 90 days.");
  const pitch = (input.pitch ?? "").trim();
  if (pitch.length < 20) fail("Write a pitch of at least 20 characters.");
  const frame = input.testFrameUrl?.trim() || null;
  if (frame && !isHttpUrl(frame)) fail("Style test frame must be a http(s) link.");
  const existing = one<{ id: number }>("SELECT id FROM bids WHERE request_id = ? AND creator_id = ?", requestId, userId);
  if (existing) {
    run("UPDATE bids SET price_cents = ?, turnaround_days = ?, pitch = ?, test_frame_url = ? WHERE id = ?", input.priceCents, input.turnaroundDays, pitch, frame, existing.id);
    return existing.id;
  }
  return run(
    "INSERT INTO bids (request_id, creator_id, price_cents, turnaround_days, pitch, test_frame_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    requestId, userId, input.priceCents, input.turnaroundDays, pitch, frame, nowIso(now),
  ).id;
}

export function toggleBidVote(userId: number, bidId: number) {
  getUser(userId);
  const bid = one<{ id: number; request_id: number; status: string }>("SELECT id, request_id, status FROM bids WHERE id = ?", bidId) ?? fail("Bid not found.");
  const req = getRequest(bid.request_id);
  if (req.status !== "funding" || bid.status !== "active") fail("Voting is closed on this request.");
  const backed = one("SELECT 1 FROM pledges WHERE request_id = ? AND backer_id = ? AND status = 'held'", bid.request_id, userId);
  if (!backed) fail("Only backers of this request can upvote bids.");
  const existing = one("SELECT 1 FROM bid_votes WHERE bid_id = ? AND user_id = ?", bidId, userId);
  if (existing) run("DELETE FROM bid_votes WHERE bid_id = ? AND user_id = ?", bidId, userId);
  else run("INSERT INTO bid_votes (bid_id, user_id) VALUES (?, ?)", bidId, userId);
  return !existing;
}

export function selectWinner(userId: number, requestId: number, bidId: number) {
  const req = getRequest(requestId);
  if (req.requester_id !== userId) fail("Only the requester can pick the winner.");
  if (req.status !== "funding") fail("A winner has already been picked.");
  const bid = one<{ id: number; request_id: number; price_cents: number; status: string }>("SELECT * FROM bids WHERE id = ?", bidId) ?? fail("Bid not found.");
  if (bid.request_id !== requestId || bid.status !== "active") fail("That bid is not active on this request.");
  const pool = heldTotal(requestId);
  if (pool < bid.price_cents) fail(`Escrow holds ${pool / 100} USD; this bid needs ${bid.price_cents / 100} USD. Wait for more pledges or pick another bid.`);
  tx(() => {
    run("UPDATE bids SET status = CASE WHEN id = ? THEN 'won' ELSE 'lost' END WHERE request_id = ? AND status = 'active'", bidId, requestId);
    run("UPDATE requests SET status = 'in_production', winner_bid_id = ? WHERE id = ?", bidId, requestId);
  });
}

function winningBid(req: RequestRow) {
  if (!req.winner_bid_id) fail("No creator has been appointed.");
  return one<{ id: number; creator_id: number; price_cents: number }>("SELECT * FROM bids WHERE id = ?", req.winner_bid_id)!;
}

export function submitDelivery(userId: number, requestId: number, videoUrl: string, notes: string, now = new Date()) {
  const req = getRequest(requestId);
  if (req.status !== "in_production") fail("This request is not waiting on a delivery.");
  if (isPastDeadline(req.deadline, now)) fail("The deadline has passed; backers are being refunded.");
  const bid = winningBid(req);
  if (bid.creator_id !== userId) fail("Only the appointed creator can deliver.");
  const url = (videoUrl ?? "").trim();
  if (!isHttpUrl(url)) fail("Delivery must be a http(s) link to the finished redo.");
  return tx(() => {
    const { id } = run(
      "INSERT INTO deliveries (request_id, bid_id, creator_id, video_url, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      requestId, bid.id, userId, url, (notes ?? "").trim(), nowIso(now),
    );
    run("UPDATE requests SET status = 'delivered' WHERE id = ?", requestId);
    return id;
  });
}

function latestDelivery(requestId: number) {
  return one<{ id: number; creator_id: number; video_url: string; status: string; created_at: string }>(
    "SELECT * FROM deliveries WHERE request_id = ? ORDER BY id DESC LIMIT 1",
    requestId,
  ) ?? fail("Nothing has been delivered yet.");
}

async function settle(req: RequestRow, deliveryId: number, rating: number | null, review: string, now: Date, memo = "Released to creator") {
  const bid = winningBid(req);
  return withRequestLock(req, ["delivered", "disputed"], "This delivery is already being settled.", () => settleLocked(req, bid, deliveryId, rating, review, now, memo));
}

async function settleLocked(
  req: RequestRow,
  bid: { id: number; creator_id: number },
  deliveryId: number,
  rating: number | null,
  review: string,
  now: Date,
  memo: string,
) {
  const held = all<{ id: number; backer_id: number; amount_cents: number; provider_ref: string }>(
    "SELECT id, backer_id, amount_cents, provider_ref FROM pledges WHERE request_id = ? AND status = 'held'",
    req.id,
  );
  const gross = held.reduce((s, p) => s + p.amount_cents, 0);
  const split = splitPayout(gross, config.platformFeeBps);
  type Pledge = (typeof held)[number];
  const captures: { pledge: Pledge; ref: string }[] = [];
  for (const p of held) captures.push({ pledge: p, ...(await payments().capture(p.provider_ref, p.amount_cents)) });
  const payout = split.creatorCents > 0 ? await payments().payout({ amountCents: split.creatorCents, creatorId: bid.creator_id, requestId: req.id }) : null;
  const delivery = one<{ video_url: string }>("SELECT video_url FROM deliveries WHERE id = ?", deliveryId)!;
  tx(() => {
    for (const c of captures) {
      run("UPDATE pledges SET status = 'captured' WHERE id = ? AND status = 'held'", c.pledge.id);
      ledger({ requestId: req.id, userId: c.pledge.backer_id, kind: "capture", amountCents: c.pledge.amount_cents, ref: c.ref, memo: `Pledge #${c.pledge.id} captured` });
    }
    ledger({ requestId: req.id, userId: null, kind: "fee", amountCents: split.feeCents, ref: `fee_${req.id}`, memo: `Platform fee ${config.platformFeeBps / 100}%` });
    if (payout) ledger({ requestId: req.id, userId: bid.creator_id, kind: "payout", amountCents: split.creatorCents, ref: payout.ref, memo });
    run("UPDATE deliveries SET status = 'accepted', rating = ?, review = ?, decided_at = ? WHERE id = ?", rating, review || null, nowIso(now), deliveryId);
    run(
      "UPDATE users SET completed_jobs = completed_jobs + 1, rating_sum = rating_sum + ?, rating_count = rating_count + ? WHERE id = ?",
      rating ?? 0, rating ? 1 : 0, bid.creator_id,
    );
    run(
      "INSERT INTO portfolio (creator_id, title, anime_title, before_url, after_url, request_id, hue, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      bid.creator_id, req.headline, req.anime_title, req.source_url, delivery.video_url, req.id, req.hue, nowIso(now),
    );
    run("UPDATE requests SET status = 'completed' WHERE id = ?", req.id);
  });
  return split;
}

export async function acceptDelivery(userId: number, requestId: number, rating: number, review = "", now = new Date()) {
  const req = getRequest(requestId);
  if (req.requester_id !== userId) fail("Only the requester can accept the delivery.");
  if (req.status !== "delivered") fail("There is no delivery waiting for review.");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail("Rate the redo from 1 to 5 stars.");
  return settle(req, latestDelivery(requestId).id, rating, review.trim(), now);
}

export function openDispute(userId: number, requestId: number, reason: string, now = new Date()) {
  const req = getRequest(requestId);
  if (req.requester_id !== userId) fail("Only the requester can dispute the delivery.");
  if (req.status !== "delivered") fail("There is no delivery to dispute.");
  const text = (reason ?? "").trim();
  if (text.length < 10) fail("Explain what is wrong with the delivery.");
  const delivery = latestDelivery(requestId);
  if (autoAcceptAt(delivery.created_at).getTime() <= now.getTime()) fail("The review window has closed; this delivery auto-accepts.");
  return tx(() => {
    run("UPDATE deliveries SET status = 'disputed' WHERE id = ?", delivery.id);
    run("UPDATE requests SET status = 'disputed' WHERE id = ?", requestId);
    return run("INSERT INTO disputes (request_id, delivery_id, opened_by, reason) VALUES (?, ?, ?, ?)", requestId, delivery.id, userId, text).id;
  });
}

async function withRequestLock<T>(req: RequestRow, from: RequestStatus[], busy: string, fn: () => Promise<T>) {
  const marks = from.map(() => "?").join(", ");
  const lock = run(`UPDATE requests SET status = 'settling' WHERE id = ? AND status IN (${marks})`, req.id, ...from);
  if (lock.changes !== 1) fail(busy);
  try {
    return await fn();
  } catch (err) {
    run("UPDATE requests SET status = ? WHERE id = ? AND status = 'settling'", req.status, req.id);
    throw err;
  }
}

async function refundHeld(requestId: number, memo: string) {
  const held = all<{ id: number; backer_id: number; amount_cents: number; provider_ref: string }>(
    "SELECT id, backer_id, amount_cents, provider_ref FROM pledges WHERE request_id = ? AND status = 'held'",
    requestId,
  );
  const refunds: { pledge: (typeof held)[number]; ref: string }[] = [];
  for (const p of held) refunds.push({ pledge: p, ...(await payments().refund(p.provider_ref, p.amount_cents)) });
  return () => {
    let total = 0;
    for (const r of refunds) {
      if (run("UPDATE pledges SET status = 'refunded' WHERE id = ? AND status = 'held'", r.pledge.id).changes !== 1) continue;
      ledger({ requestId, userId: r.pledge.backer_id, kind: "refund", amountCents: r.pledge.amount_cents, ref: r.ref, memo });
      total += r.pledge.amount_cents;
    }
    return total;
  };
}

export async function resolveDispute(adminId: number, disputeId: number, outcome: "release" | "refund", note = "", now = new Date()) {
  if (!getUser(adminId).is_admin) fail("Admins only.");
  const dispute = one<{ id: number; request_id: number; delivery_id: number; status: string }>("SELECT * FROM disputes WHERE id = ?", disputeId) ?? fail("Dispute not found.");
  if (dispute.status !== "open") fail("Dispute already resolved.");
  const req = getRequest(dispute.request_id);
  if (req.status !== "disputed") fail("This request is no longer in dispute.");
  if (outcome === "release") {
    await settle(req, dispute.delivery_id, null, "", now);
  } else {
    await withRequestLock(req, ["disputed"], "This dispute is already being resolved.", async () => {
      const commit = await refundHeld(req.id, "Refunded after dispute");
      tx(() => {
        commit();
        run("UPDATE deliveries SET status = 'rejected', decided_at = ? WHERE id = ?", nowIso(now), dispute.delivery_id);
        run("UPDATE requests SET status = 'refunded' WHERE id = ?", req.id);
      });
    });
  }
  run("UPDATE disputes SET status = ?, resolution = ?, resolved_at = ? WHERE id = ?", `resolved_${outcome}`, note || null, nowIso(now), disputeId);
}

export function autoAcceptAt(deliveredAt: string) {
  return new Date(new Date(deliveredAt).getTime() + config.autoAcceptDays * 86400000);
}

const EXPIRABLE: RequestStatus[] = ["funding", "in_production"];

export async function sweepExpired(now = new Date()) {
  let autoAccepted = 0;
  const delivered = all<RequestRow & { delivery_id: number; delivered_at: string }>(
    `SELECT r.*, d.id AS delivery_id, d.created_at AS delivered_at FROM requests r
     JOIN deliveries d ON d.id = (SELECT MAX(id) FROM deliveries WHERE request_id = r.id)
     WHERE r.status = 'delivered' AND d.status = 'submitted'`,
  ).filter((r) => autoAcceptAt(r.delivered_at).getTime() <= now.getTime());
  for (const req of delivered) {
    try {
      await settle(req, req.delivery_id, null, "", now, `Released to creator (auto-accepted after ${config.autoAcceptDays} days)`);
      autoAccepted += 1;
    } catch (err) {
      if (!(err instanceof MarketError)) throw err;
    }
  }

  const due = all<RequestRow>("SELECT * FROM requests WHERE status IN ('funding', 'in_production')").filter((r) => isPastDeadline(r.deadline, now));
  let refunded = 0;
  let count = 0;
  for (const req of due) {
    try {
      await withRequestLock(req, EXPIRABLE, "busy", async () => {
        const commit = await refundHeld(req.id, "Refunded: nothing delivered by deadline");
        tx(() => {
          refunded += commit();
          run("UPDATE bids SET status = 'lost' WHERE request_id = ? AND status IN ('active', 'won')", req.id);
          run("UPDATE requests SET status = 'refunded' WHERE id = ?", req.id);
        });
      });
      count += 1;
    } catch (err) {
      if (!(err instanceof MarketError)) throw err;
    }
  }
  return { requests: count, refundedCents: refunded, autoAccepted };
}

export function reportRequest(reporterId: number | null, requestId: number, reason: string, details: string, contact: string) {
  getRequest(requestId);
  const allowed = ["copyright", "harassment", "nsfw", "spam", "other"];
  if (!allowed.includes(reason)) fail("Pick a reason.");
  return run(
    "INSERT INTO reports (request_id, reporter_id, contact, reason, details) VALUES (?, ?, ?, ?, ?)",
    requestId, reporterId, (contact ?? "").trim(), reason, (details ?? "").trim(),
  ).id;
}

export async function takeDown(adminId: number, requestId: number, reason: string, now = new Date()) {
  if (!getUser(adminId).is_admin) fail("Admins only.");
  const req = getRequest(requestId);
  if (req.status === "taken_down") fail("Already taken down.");
  const why = reason || "Policy violation";
  const hide = () => {
    run("UPDATE bids SET status = 'lost' WHERE request_id = ? AND status = 'active'", requestId);
    run("UPDATE disputes SET status = 'resolved_takedown', resolved_at = ? WHERE request_id = ? AND status = 'open'", nowIso(now), requestId);
    run("DELETE FROM portfolio WHERE request_id = ?", requestId);
    run("UPDATE requests SET status = 'taken_down', takedown_reason = ? WHERE id = ?", why, requestId);
    run("UPDATE reports SET status = 'actioned' WHERE request_id = ? AND status = 'open'", requestId);
  };
  if (req.status === "completed" || req.status === "refunded") {
    tx(hide);
    return;
  }
  await withRequestLock(req, ["funding", "in_production", "delivered", "disputed"], "This request is settling; try again in a moment.", async () => {
    const commit = await refundHeld(requestId, "Refunded: request taken down");
    tx(() => {
      commit();
      run("UPDATE deliveries SET status = 'rejected', decided_at = ? WHERE request_id = ? AND status IN ('submitted', 'disputed')", nowIso(now), requestId);
      hide();
    });
  });
}

export function dismissReport(adminId: number, reportId: number) {
  if (!getUser(adminId).is_admin) fail("Admins only.");
  run("UPDATE reports SET status = 'dismissed' WHERE id = ?", reportId);
}

export function setCreatorMode(userId: number, on: boolean, headline?: string) {
  run("UPDATE users SET is_creator = ?, headline = COALESCE(?, headline) WHERE id = ?", on ? 1 : 0, headline?.trim() || null, userId);
}

export function addPortfolioItem(userId: number, item: { title: string; animeTitle: string; beforeUrl: string; afterUrl: string }) {
  const user = getUser(userId);
  if (!user.is_creator) fail("Turn on your creator profile first.");
  if (!item.title.trim() || !item.animeTitle.trim()) fail("Title and anime are required.");
  if (!isHttpUrl(item.beforeUrl) || !isHttpUrl(item.afterUrl)) fail("Before and after must be http(s) links.");
  return run(
    "INSERT INTO portfolio (creator_id, title, anime_title, before_url, after_url, hue) VALUES (?, ?, ?, ?, ?, ?)",
    userId, item.title.trim(), item.animeTitle.trim(), item.beforeUrl.trim(), item.afterUrl.trim(), Math.floor(Math.random() * 360),
  ).id;
}
