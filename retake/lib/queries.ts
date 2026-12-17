import { all, one } from "./db";
import type { RequestStatus } from "./market";
import { rankBids } from "./scoring";

export type RequestCard = {
  id: number;
  headline: string;
  anime_title: string;
  episode: string;
  timestamp: string;
  goal_cents: number;
  deadline: string;
  status: RequestStatus;
  hue: number;
  created_at: string;
  requester_handle: string;
  requester_name: string;
  pledged_cents: number;
  backers: number;
  bids: number;
  recent_cents: number;
  recent_backers: number;
};

const CARD_SQL = `
SELECT r.id, r.headline, r.anime_title, r.episode, r.timestamp, r.goal_cents, r.deadline, r.status, r.hue, r.created_at,
  u.handle AS requester_handle, u.name AS requester_name,
  COALESCE((SELECT SUM(amount_cents) FROM pledges p WHERE p.request_id = r.id AND p.status IN ('held', 'captured')), 0) AS pledged_cents,
  (SELECT COUNT(DISTINCT backer_id) FROM pledges p WHERE p.request_id = r.id AND p.status IN ('held', 'captured')) AS backers,
  (SELECT COUNT(*) FROM bids b WHERE b.request_id = r.id) AS bids,
  COALESCE((SELECT SUM(amount_cents) FROM pledges p WHERE p.request_id = r.id AND p.status = 'held' AND p.created_at > ?), 0) AS recent_cents,
  (SELECT COUNT(DISTINCT backer_id) FROM pledges p WHERE p.request_id = r.id AND p.status = 'held' AND p.created_at > ?) AS recent_backers
FROM requests r JOIN users u ON u.id = r.requester_id`;

function weekAgo() {
  return new Date(Date.now() - 7 * 86400000).toISOString();
}

export function listRequests(where = "", ...params: (string | number)[]) {
  const w = weekAgo();
  return all<RequestCard>(`${CARD_SQL} ${where}`, w, w, ...params);
}

export function trendingRequests(limit = 6) {
  return listRequests("WHERE r.status = 'funding'")
    .map((r) => ({ ...r, heat: r.recent_cents / 100 + r.recent_backers * 25 + r.bids * 15 }))
    .sort((a, b) => b.heat - a.heat)
    .slice(0, limit);
}

export function mostFunded(limit = 6) {
  return listRequests("WHERE r.status IN ('funding', 'in_production', 'delivered') ORDER BY pledged_cents DESC LIMIT ?", limit);
}

export function recentlyCompleted(limit = 3) {
  return all<{
    request_id: number; headline: string; anime_title: string; hue: number; before_url: string; after_url: string;
    creator_handle: string; creator_name: string; creator_hue: number; rating: number | null; review: string | null;
  }>(
    `SELECT r.id AS request_id, r.headline, r.anime_title, r.hue, r.source_url AS before_url, d.video_url AS after_url,
       u.handle AS creator_handle, u.name AS creator_name, u.hue AS creator_hue, d.rating, d.review
     FROM deliveries d JOIN requests r ON r.id = d.request_id JOIN users u ON u.id = d.creator_id
     WHERE d.status = 'accepted' AND r.status = 'completed' ORDER BY d.decided_at DESC LIMIT ?`,
    limit,
  );
}

export function platformStats() {
  return one<{ held: number; paid: number; requests: number; creators: number }>(
    `SELECT
      COALESCE((SELECT SUM(amount_cents) FROM pledges WHERE status = 'held'), 0) AS held,
      COALESCE((SELECT SUM(amount_cents) FROM ledger WHERE kind = 'payout'), 0) AS paid,
      (SELECT COUNT(*) FROM requests WHERE status != 'taken_down') AS requests,
      (SELECT COUNT(*) FROM users WHERE is_creator = 1) AS creators`,
  )!;
}

export type RequestDetail = RequestCard & {
  requester_id: number;
  requester_hue: number;
  source_url: string;
  problem: string;
  vision: string;
  winner_bid_id: number | null;
  takedown_reason: string | null;
  held_cents: number;
};

export function getRequestDetail(id: number): RequestDetail | undefined {
  const card = listRequests("WHERE r.id = ?", id)[0];
  if (!card) return undefined;
  const extra = one<Omit<RequestDetail, keyof RequestCard>>(
    `SELECT r.requester_id, u.hue AS requester_hue, r.source_url, r.problem, r.vision, r.winner_bid_id, r.takedown_reason,
       COALESCE((SELECT SUM(amount_cents) FROM pledges p WHERE p.request_id = r.id AND p.status = 'held'), 0) AS held_cents
     FROM requests r JOIN users u ON u.id = r.requester_id WHERE r.id = ?`,
    id,
  )!;
  return { ...card, ...extra };
}

export function getReferences(id: number) {
  return all<{ id: number; url: string; kind: "image" | "link" }>("SELECT * FROM reference_links WHERE request_id = ? ORDER BY id", id);
}

export type BidRow = {
  id: number;
  creator_id: number;
  creator_name: string;
  creator_handle: string;
  creator_hue: number;
  headline: string;
  price_cents: number;
  turnaround_days: number;
  pitch: string;
  test_frame_url: string | null;
  status: string;
  created_at: string;
  rating_sum: number;
  rating_count: number;
  completed_jobs: number;
  votes: number;
};

export function getRankedBids(requestId: number, goalCents: number, viewerId: number | null) {
  const rows = all<BidRow & { voted: number }>(
    `SELECT b.*, u.name AS creator_name, u.handle AS creator_handle, u.hue AS creator_hue, u.headline, u.rating_sum, u.rating_count, u.completed_jobs,
       (SELECT COUNT(*) FROM bid_votes v WHERE v.bid_id = b.id) AS votes,
       (SELECT COUNT(*) FROM bid_votes v WHERE v.bid_id = b.id AND v.user_id = ?) AS voted
     FROM bids b JOIN users u ON u.id = b.creator_id WHERE b.request_id = ?`,
    viewerId ?? -1,
    requestId,
  );
  return rankBids(
    rows.map((r) => ({
      ...r,
      priceCents: r.price_cents,
      goalCents,
      creatorRating: r.rating_count ? r.rating_sum / r.rating_count : null,
      creatorCompletedJobs: r.completed_jobs,
      createdAt: r.created_at,
    })),
  );
}

export function getPledges(requestId: number) {
  return all<{ id: number; amount_cents: number; status: string; created_at: string; name: string; handle: string; hue: number }>(
    `SELECT p.id, p.amount_cents, p.status, p.created_at, u.name, u.handle, u.hue FROM pledges p JOIN users u ON u.id = p.backer_id
     WHERE p.request_id = ? ORDER BY p.created_at DESC`,
    requestId,
  );
}

export function getDelivery(requestId: number) {
  return one<{ id: number; creator_id: number; video_url: string; notes: string; status: string; rating: number | null; review: string | null; created_at: string; decided_at: string | null }>(
    "SELECT * FROM deliveries WHERE request_id = ? ORDER BY id DESC LIMIT 1",
    requestId,
  );
}

export function getLedger(requestId: number) {
  return all<{ id: number; kind: string; amount_cents: number; provider: string; provider_ref: string; memo: string; created_at: string; handle: string | null }>(
    `SELECT l.*, u.handle FROM ledger l LEFT JOIN users u ON u.id = l.user_id WHERE l.request_id = ? ORDER BY l.id DESC`,
    requestId,
  );
}

export function getOpenDispute(requestId: number) {
  return one<{ id: number; reason: string; created_at: string }>("SELECT * FROM disputes WHERE request_id = ? AND status = 'open'", requestId);
}

export type CreatorRow = {
  id: number; name: string; handle: string; hue: number; headline: string; bio: string;
  rating_sum: number; rating_count: number; completed_jobs: number; portfolio: number; earned_cents: number;
};

const CREATOR_SQL = `SELECT u.id, u.name, u.handle, u.hue, u.headline, u.bio, u.rating_sum, u.rating_count, u.completed_jobs,
  (SELECT COUNT(*) FROM portfolio p WHERE p.creator_id = u.id) AS portfolio,
  COALESCE((SELECT SUM(amount_cents) FROM ledger l WHERE l.user_id = u.id AND l.kind = 'payout'), 0) AS earned_cents
  FROM users u WHERE u.is_creator = 1`;

export function listCreators() {
  return all<CreatorRow>(`${CREATOR_SQL} ORDER BY u.completed_jobs DESC, u.rating_sum DESC`);
}

export function getCreator(handle: string) {
  return one<CreatorRow>(`${CREATOR_SQL} AND u.handle = ?`, handle);
}

export function getPortfolio(creatorId: number) {
  return all<{ id: number; title: string; anime_title: string; before_url: string; after_url: string; hue: number; request_id: number | null; created_at: string }>(
    "SELECT * FROM portfolio WHERE creator_id = ? ORDER BY created_at DESC, id DESC",
    creatorId,
  );
}

export function getCreatorBids(creatorId: number) {
  return all<{ id: number; request_id: number; headline: string; anime_title: string; price_cents: number; status: string; request_status: RequestStatus }>(
    `SELECT b.id, b.request_id, r.headline, r.anime_title, b.price_cents, b.status, r.status AS request_status
     FROM bids b JOIN requests r ON r.id = b.request_id WHERE b.creator_id = ? AND r.status != 'taken_down' ORDER BY b.created_at DESC`,
    creatorId,
  );
}

export function getReviews(creatorId: number) {
  return all<{ rating: number; review: string; headline: string; request_id: number; reviewer: string }>(
    `SELECT d.rating, d.review, r.headline, r.id AS request_id, u.handle AS reviewer
     FROM deliveries d JOIN requests r ON r.id = d.request_id JOIN users u ON u.id = r.requester_id
     WHERE d.creator_id = ? AND d.status = 'accepted' AND d.rating IS NOT NULL AND r.status = 'completed' ORDER BY d.decided_at DESC`,
    creatorId,
  );
}

export function getMyPledges(userId: number) {
  return all<{ id: number; request_id: number; headline: string; amount_cents: number; status: string; request_status: RequestStatus; created_at: string }>(
    `SELECT p.id, p.request_id, r.headline, p.amount_cents, p.status, r.status AS request_status, p.created_at
     FROM pledges p JOIN requests r ON r.id = p.request_id WHERE p.backer_id = ? ORDER BY p.created_at DESC`,
    userId,
  );
}

export function getWallet(userId: number) {
  return one<{ earned: number; held: number; refunded: number; captured: number }>(
    `SELECT
      COALESCE((SELECT SUM(amount_cents) FROM ledger WHERE user_id = ? AND kind = 'payout'), 0) AS earned,
      COALESCE((SELECT SUM(amount_cents) FROM pledges WHERE backer_id = ? AND status = 'held'), 0) AS held,
      COALESCE((SELECT SUM(amount_cents) FROM pledges WHERE backer_id = ? AND status = 'refunded'), 0) AS refunded,
      COALESCE((SELECT SUM(amount_cents) FROM pledges WHERE backer_id = ? AND status = 'captured'), 0) AS captured`,
    userId, userId, userId, userId,
  )!;
}

export function adminQueues() {
  return {
    reports: all<{ id: number; request_id: number; headline: string; reason: string; details: string; contact: string; status: string; created_at: string; request_status: string }>(
      `SELECT rp.*, r.headline, r.status AS request_status FROM reports rp JOIN requests r ON r.id = rp.request_id ORDER BY rp.status = 'open' DESC, rp.created_at DESC`,
    ),
    disputes: all<{ id: number; request_id: number; headline: string; reason: string; status: string; created_at: string; held: number }>(
      `SELECT d.*, r.headline, COALESCE((SELECT SUM(amount_cents) FROM pledges p WHERE p.request_id = r.id AND p.status = 'held'), 0) AS held
       FROM disputes d JOIN requests r ON r.id = d.request_id ORDER BY d.status = 'open' DESC, d.created_at DESC`,
    ),
    ledger: all<{ id: number; request_id: number; kind: string; amount_cents: number; provider_ref: string; memo: string; created_at: string; handle: string | null }>(
      `SELECT l.*, u.handle FROM ledger l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 40`,
    ),
  };
}
