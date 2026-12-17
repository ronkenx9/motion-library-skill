import { config } from "./config";

export type BidScoreInput = {
  priceCents: number;
  goalCents: number;
  creatorRating: number | null;
  creatorCompletedJobs: number;
};

export type BidScore = {
  total: number;
  rating: number;
  experience: number;
  priceFit: number;
};

const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function priceFit(priceCents: number, goalCents: number) {
  if (goalCents <= 0) return 0;
  const ratio = priceCents / goalCents;
  if (ratio <= 1) return clamp(0.6 + 0.4 * (1 - ratio));
  return clamp(0.6 - (ratio - 1));
}

export function experienceScore(completedJobs: number, saturation = config.scoring.experienceSaturation) {
  if (completedJobs <= 0) return 0;
  return clamp(Math.log1p(completedJobs) / Math.log1p(saturation));
}

export function ratingScore(rating: number | null, completedJobs: number) {
  const r = rating === null || completedJobs === 0 ? config.scoring.newCreatorRating : rating;
  return clamp((r - 1) / 4);
}

export function scoreBid(input: BidScoreInput, weights = config.scoring): BidScore {
  const rating = ratingScore(input.creatorRating, input.creatorCompletedJobs);
  const experience = experienceScore(input.creatorCompletedJobs, weights.experienceSaturation);
  const fit = priceFit(input.priceCents, input.goalCents);
  const sum = weights.ratingWeight + weights.experienceWeight + weights.priceWeight;
  const total = (rating * weights.ratingWeight + experience * weights.experienceWeight + fit * weights.priceWeight) / sum;
  return {
    total: Math.round(total * 100),
    rating: Math.round(rating * 100),
    experience: Math.round(experience * 100),
    priceFit: Math.round(fit * 100),
  };
}

export function rankBids<T extends BidScoreInput & { id: number; createdAt: string }>(bids: T[]) {
  return bids
    .map((bid) => ({ ...bid, score: scoreBid(bid) }))
    .sort((a, b) => b.score.total - a.score.total || a.priceCents - b.priceCents || a.createdAt.localeCompare(b.createdAt));
}
