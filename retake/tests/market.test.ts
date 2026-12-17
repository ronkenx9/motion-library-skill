import { beforeEach, describe, expect, it } from "vitest";
import { all, one } from "@/lib/db";
import {
  acceptDelivery,
  createRequest,
  heldTotal,
  openDispute,
  pledge,
  placeBid,
  resolveDispute,
  selectWinner,
  submitDelivery,
  sweepExpired,
  takeDown,
  toggleBidVote,
} from "@/lib/market";
import type { MockPaymentProvider } from "@/lib/payments/mock";
import { NOW, freshMarket, makeUser, requestInput } from "./helpers";

let provider: MockPaymentProvider;
let requester: number, backerA: number, backerB: number, creator: number, rival: number, admin: number;

beforeEach(() => {
  provider = freshMarket();
  requester = makeUser();
  backerA = makeUser();
  backerB = makeUser();
  creator = makeUser({ creator: true, ratingSum: 47, ratingCount: 10, jobs: 10 });
  rival = makeUser({ creator: true });
  admin = makeUser({ admin: true });
});

const status = (id: number) => one<{ status: string }>("SELECT status FROM requests WHERE id = ?", id)!.status;
const ledgerSum = (id: number, kind: string) =>
  one<{ s: number }>("SELECT COALESCE(SUM(amount_cents),0) AS s FROM ledger WHERE request_id = ? AND kind = ?", id, kind)!.s;

async function fundedWithBid(pledges: [number, number][] = [[backerA, 30000], [backerB, 25000]], price = 45000) {
  const id = createRequest(requester, requestInput(), NOW);
  for (const [who, cents] of pledges) await pledge(who, id, cents, NOW);
  const bid = placeBid(creator, id, { priceCents: price, turnaroundDays: 7, pitch: "Keyframes by hand, Clean 4.5 for in-betweens." }, NOW);
  return { id, bid };
}

describe("requests", () => {
  it("stores links, not uploads, and tags image references", () => {
    const id = createRequest(requester, requestInput(), NOW);
    const refs = all<{ kind: string }>("SELECT kind FROM reference_links WHERE request_id = ? ORDER BY id", id);
    expect(refs.map((r) => r.kind)).toEqual(["image", "link"]);
    expect(() => createRequest(requester, requestInput({ sourceUrl: "file:///clip.mp4" }), NOW)).toThrow(/link/);
    expect(() => createRequest(requester, requestInput({ goalCents: 100 }), NOW)).toThrow(/goal/i);
    expect(() => createRequest(requester, requestInput({ deadline: "2026-12-17" }), NOW)).toThrow(/deadline/i);
    expect(() => createRequest(requester, requestInput({ deadline: "2027-99-99" }), NOW)).toThrow(/deadline/i);
    expect(() => createRequest(requester, requestInput({ deadline: "2027-02-30" }), NOW)).toThrow(/deadline/i);
  });
});

describe("pledges and escrow", () => {
  it("holds pledges through the provider and totals them", async () => {
    const { id } = await fundedWithBid();
    expect(heldTotal(id)).toBe(55000);
    expect(provider.calls.filter((c) => c.op === "hold")).toHaveLength(2);
    expect(ledgerSum(id, "hold")).toBe(55000);
  });

  it("rejects pledges below the minimum or after the deadline", async () => {
    const id = createRequest(requester, requestInput(), NOW);
    await expect(pledge(backerA, id, 50, NOW)).rejects.toThrow(/Minimum/);
    await expect(pledge(backerA, id, 1000, new Date("2027-02-01T00:00:00Z"))).rejects.toThrow(/deadline/);
  });

  it("refunds every held pledge when the deadline passes without delivery", async () => {
    const { id } = await fundedWithBid();
    const res = await sweepExpired(new Date("2027-02-01T00:00:00Z"));
    expect(res).toEqual({ requests: 1, refundedCents: 55000, autoAccepted: 0 });
    expect(status(id)).toBe("refunded");
    expect(heldTotal(id)).toBe(0);
    expect(ledgerSum(id, "refund")).toBe(55000);
    expect(ledgerSum(id, "payout")).toBe(0);
  });

  it("auto-accepts a delivery the requester ignores, and never refunds a delivered request", async () => {
    const a = await fundedWithBid();
    selectWinner(requester, a.id, a.bid);
    const deliveredAt = new Date("2027-01-29T12:00:00Z");
    submitDelivery(creator, a.id, "https://example.com/redo", "", deliveredAt);
    const pastDeadline = new Date("2027-02-01T00:00:00Z");
    expect(await sweepExpired(pastDeadline)).toEqual({ requests: 0, refundedCents: 0, autoAccepted: 0 });
    expect(status(a.id)).toBe("delivered");
    const res = await sweepExpired(new Date("2027-02-01T12:00:00Z"));
    expect(res.autoAccepted).toBe(1);
    expect(status(a.id)).toBe("completed");
    expect(ledgerSum(a.id, "refund")).toBe(0);
    expect(ledgerSum(a.id, "fee")).toBe(5500);
    expect(ledgerSum(a.id, "payout")).toBe(49500);
    const d = one<{ status: string; rating: number | null }>("SELECT status, rating FROM deliveries WHERE request_id = ?", a.id)!;
    expect(d).toEqual({ status: "accepted", rating: null });
    expect(one<{ completed_jobs: number; rating_count: number }>("SELECT completed_jobs, rating_count FROM users WHERE id = ?", creator)).toEqual({ completed_jobs: 11, rating_count: 10 });
    expect((await sweepExpired(new Date("2027-03-01T00:00:00Z"))).autoAccepted).toBe(0);
    expect(ledgerSum(a.id, "payout")).toBe(49500);
  });

  it("does not auto-accept a disputed delivery or one the requester already accepted", async () => {
    const a = await fundedWithBid();
    selectWinner(requester, a.id, a.bid);
    submitDelivery(creator, a.id, "https://example.com/redo", "", NOW);
    openDispute(requester, a.id, "Clip is far shorter than the brief", NOW);
    const b = await fundedWithBid();
    selectWinner(requester, b.id, b.bid);
    submitDelivery(creator, b.id, "https://example.com/redo", "", NOW);
    await acceptDelivery(requester, b.id, 4, "", NOW);
    const later = new Date("2027-03-01T00:00:00Z");
    expect(await sweepExpired(later)).toEqual({ requests: 0, refundedCents: 0, autoAccepted: 0 });
    expect(status(a.id)).toBe("disputed");
    expect(ledgerSum(a.id, "payout")).toBe(0);
    expect(ledgerSum(b.id, "payout")).toBe(49500);
  });

  it("closes the dispute window when auto-accept is due", async () => {
    const { id, bid } = await fundedWithBid();
    selectWinner(requester, id, bid);
    submitDelivery(creator, id, "https://example.com/redo", "", NOW);
    expect(() => openDispute(requester, id, "Clip is far shorter than the brief", new Date("2026-12-20T12:00:00Z"))).toThrow(/window/);
    expect(status(id)).toBe("delivered");
  });

  it("refuses a delivery after the deadline so the refund stands", async () => {
    const { id, bid } = await fundedWithBid();
    selectWinner(requester, id, bid);
    expect(() => submitDelivery(creator, id, "https://example.com/redo", "", new Date("2027-02-01T00:00:00Z"))).toThrow(/deadline/);
  });

  it("refunds each pledge once when sweeps overlap", async () => {
    const { id } = await fundedWithBid();
    const late = new Date("2027-02-01T00:00:00Z");
    const [x, y] = await Promise.all([sweepExpired(late), sweepExpired(late)]);
    expect(x.requests + y.requests).toBe(1);
    expect(ledgerSum(id, "refund")).toBe(55000);
    expect(provider.calls.filter((c) => c.op === "refund")).toHaveLength(2);
  });
});

describe("bidding", () => {
  it("only lets creators bid, once per request, and not on their own request", async () => {
    const id = createRequest(requester, requestInput(), NOW);
    expect(() => placeBid(backerA, id, { priceCents: 1000, turnaroundDays: 3, pitch: "I would like to do this one please" }, NOW)).toThrow(/creator/);
    const own = createRequest(creator, requestInput(), NOW);
    expect(() => placeBid(creator, own, { priceCents: 1000, turnaroundDays: 3, pitch: "I would like to do this one please" }, NOW)).toThrow(/own/);
    const first = placeBid(creator, id, { priceCents: 1000, turnaroundDays: 3, pitch: "I would like to do this one please" }, NOW);
    const again = placeBid(creator, id, { priceCents: 900, turnaroundDays: 2, pitch: "Revised: cheaper and faster turnaround" }, NOW);
    expect(again).toBe(first);
    expect(one<{ price_cents: number }>("SELECT price_cents FROM bids WHERE id = ?", first)!.price_cents).toBe(900);
  });

  it("lets only backers upvote, as a toggle", async () => {
    const { bid } = await fundedWithBid();
    expect(() => toggleBidVote(rival, bid)).toThrow(/backers/);
    expect(toggleBidVote(backerA, bid)).toBe(true);
    expect(toggleBidVote(backerA, bid)).toBe(false);
  });

  it("only the requester can pick, and only a bid escrow can cover", async () => {
    const { id, bid } = await fundedWithBid([[backerA, 10000]]);
    expect(() => selectWinner(backerA, id, bid)).toThrow(/requester/);
    expect(() => selectWinner(requester, id, bid)).toThrow(/Escrow/);
    await pledge(backerB, id, 35000, NOW);
    const lose = placeBid(rival, id, { priceCents: 20000, turnaroundDays: 4, pitch: "Fast and clean, newcomer pricing." }, NOW);
    selectWinner(requester, id, bid);
    expect(status(id)).toBe("in_production");
    expect(one<{ status: string }>("SELECT status FROM bids WHERE id = ?", lose)!.status).toBe("lost");
    expect(() => placeBid(rival, id, { priceCents: 100, turnaroundDays: 1, pitch: "Late bid should be refused." }, NOW)).toThrow(/closed/);
  });
});

describe("delivery and payout", () => {
  it("captures escrow and pays the creator minus the 10% fee on acceptance", async () => {
    const { id, bid } = await fundedWithBid();
    selectWinner(requester, id, bid);
    await pledge(backerB, id, 5000, NOW);
    expect(() => submitDelivery(rival, id, "https://example.com/redo", "", NOW)).toThrow(/appointed/);
    submitDelivery(creator, id, "https://example.com/redo", "v1", NOW);
    await expect(acceptDelivery(backerA, id, 5)).rejects.toThrow(/requester/);
    const split = await acceptDelivery(requester, id, 5, "Gorgeous", NOW);
    expect(split).toEqual({ grossCents: 60000, feeCents: 6000, creatorCents: 54000 });
    expect(status(id)).toBe("completed");
    expect(heldTotal(id)).toBe(0);
    expect(ledgerSum(id, "capture")).toBe(60000);
    expect(ledgerSum(id, "fee")).toBe(6000);
    expect(ledgerSum(id, "payout")).toBe(54000);
    expect(provider.calls.filter((c) => c.op === "payout")).toEqual([expect.objectContaining({ amountCents: 54000 })]);
    const u = one<{ completed_jobs: number; rating_sum: number; rating_count: number }>("SELECT * FROM users WHERE id = ?", creator)!;
    expect(u).toMatchObject({ completed_jobs: 11, rating_sum: 52, rating_count: 11 });
    expect(one<{ c: number }>("SELECT COUNT(*) AS c FROM portfolio WHERE request_id = ?", id)!.c).toBe(1);
    await expect(acceptDelivery(requester, id, 5)).rejects.toThrow();
    expect(ledgerSum(id, "payout")).toBe(54000);
  });

  it("settles a double click exactly once", async () => {
    const { id, bid } = await fundedWithBid();
    selectWinner(requester, id, bid);
    submitDelivery(creator, id, "https://example.com/redo", "", NOW);
    const results = await Promise.allSettled([acceptDelivery(requester, id, 5), acceptDelivery(requester, id, 5)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(ledgerSum(id, "payout")).toBe(49500);
  });

  it("holds funds during a dispute and lets an admin refund or release", async () => {
    const a = await fundedWithBid();
    selectWinner(requester, a.id, a.bid);
    submitDelivery(creator, a.id, "https://example.com/redo", "", NOW);
    const dispute = openDispute(requester, a.id, "Character faces are off-model in every shot", NOW);
    expect(status(a.id)).toBe("disputed");
    expect(heldTotal(a.id)).toBe(55000);
    await expect(resolveDispute(requester, dispute, "refund")).rejects.toThrow(/Admins/);
    await resolveDispute(admin, dispute, "refund");
    expect(status(a.id)).toBe("refunded");
    expect(ledgerSum(a.id, "refund")).toBe(55000);
    expect(ledgerSum(a.id, "payout")).toBe(0);

    const b = await fundedWithBid();
    selectWinner(requester, b.id, b.bid);
    submitDelivery(creator, b.id, "https://example.com/redo", "", NOW);
    const d2 = openDispute(requester, b.id, "Requester is being unreasonable here", NOW);
    await resolveDispute(admin, d2, "release");
    expect(status(b.id)).toBe("completed");
    expect(ledgerSum(b.id, "payout")).toBe(49500);
  });

  it("refunds backers when a request is taken down", async () => {
    const { id } = await fundedWithBid();
    await takeDown(admin, id, "DMCA notice");
    expect(status(id)).toBe("taken_down");
    expect(ledgerSum(id, "refund")).toBe(55000);
    await expect(pledge(backerA, id, 1000, NOW)).rejects.toThrow(/no longer/);
  });

  it("closes an open dispute on takedown so it cannot republish the request", async () => {
    const { id, bid } = await fundedWithBid();
    selectWinner(requester, id, bid);
    submitDelivery(creator, id, "https://example.com/redo", "", NOW);
    const d = openDispute(requester, id, "Delivered clip is the wrong scene entirely", NOW);
    await takeDown(admin, id, "DMCA notice");
    expect(status(id)).toBe("taken_down");
    expect(ledgerSum(id, "refund")).toBe(55000);
    await expect(resolveDispute(admin, d, "refund")).rejects.toThrow(/resolved/);
    expect(status(id)).toBe("taken_down");
  });

  it("takes down a completed request without clawing back the payout", async () => {
    const { id, bid } = await fundedWithBid();
    selectWinner(requester, id, bid);
    submitDelivery(creator, id, "https://example.com/redo", "", NOW);
    await acceptDelivery(requester, id, 5, "", NOW);
    await takeDown(admin, id, "DMCA notice");
    expect(status(id)).toBe("taken_down");
    expect(ledgerSum(id, "refund")).toBe(0);
    expect(ledgerSum(id, "payout")).toBe(49500);
    expect(one<{ c: number }>("SELECT COUNT(*) AS c FROM portfolio WHERE request_id = ?", id)!.c).toBe(0);
  });
});
