import { describe, expect, it } from "vitest";
import { experienceScore, priceFit, rankBids, scoreBid } from "@/lib/scoring";

describe("bid scoring", () => {
  it("rewards bids under the goal and penalises bids over it", () => {
    expect(priceFit(25000, 50000)).toBeCloseTo(0.8);
    expect(priceFit(50000, 50000)).toBeCloseTo(0.6);
    expect(priceFit(75000, 50000)).toBeCloseTo(0.1);
    expect(priceFit(100000, 50000)).toBe(0);
  });

  it("saturates experience", () => {
    expect(experienceScore(0)).toBe(0);
    expect(experienceScore(20)).toBe(1);
    expect(experienceScore(200)).toBe(1);
    expect(experienceScore(5)).toBeGreaterThan(experienceScore(2));
  });

  it("gives an unrated newcomer a neutral prior, not a zero", () => {
    const s = scoreBid({ priceCents: 40000, goalCents: 50000, creatorRating: null, creatorCompletedJobs: 0 });
    expect(s.rating).toBe(63);
    expect(s.experience).toBe(0);
    expect(s.total).toBeGreaterThan(30);
  });

  it("ranks a proven creator above a newcomer at a similar price", () => {
    const ranked = rankBids([
      { id: 1, createdAt: "a", priceCents: 40000, goalCents: 50000, creatorRating: null, creatorCompletedJobs: 0 },
      { id: 2, createdAt: "b", priceCents: 45000, goalCents: 50000, creatorRating: 4.8, creatorCompletedJobs: 14 },
      { id: 3, createdAt: "c", priceCents: 90000, goalCents: 50000, creatorRating: 4.9, creatorCompletedJobs: 3 },
    ]);
    expect(ranked.map((b) => b.id)).toEqual([2, 3, 1]);
    expect(ranked[0].score.total).toBeLessThanOrEqual(100);
  });

  it("breaks score ties by lower price", () => {
    const base = { goalCents: 50000, creatorRating: 4, creatorCompletedJobs: 3 };
    const ranked = rankBids([
      { id: 1, createdAt: "a", priceCents: 30010, ...base },
      { id: 2, createdAt: "b", priceCents: 30000, ...base },
    ]);
    expect(ranked[0].id).toBe(2);
  });
});
