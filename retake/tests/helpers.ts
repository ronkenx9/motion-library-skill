import { openDb, run, setDb } from "@/lib/db";
import { setPaymentProvider } from "@/lib/payments";
import { MockPaymentProvider } from "@/lib/payments/mock";

export const NOW = new Date("2026-12-17T12:00:00Z");

export function freshMarket() {
  setDb(openDb(":memory:"));
  const provider = new MockPaymentProvider();
  setPaymentProvider(provider);
  return provider;
}

let n = 0;
export function makeUser(opts: { creator?: boolean; admin?: boolean; ratingSum?: number; ratingCount?: number; jobs?: number } = {}) {
  n += 1;
  return run(
    "INSERT INTO users (email, name, handle, password_hash, is_creator, is_admin, rating_sum, rating_count, completed_jobs) VALUES (?, ?, ?, 'x', ?, ?, ?, ?, ?)",
    `u${n}@test.dev`, `User ${n}`, `user${n}`, opts.creator ? 1 : 0, opts.admin ? 1 : 0, opts.ratingSum ?? 0, opts.ratingCount ?? 0, opts.jobs ?? 0,
  ).id;
}

export function requestInput(overrides: Record<string, unknown> = {}) {
  return {
    headline: "Give the rooftop duel real in-betweens",
    animeTitle: "Neon Ronin 2099",
    episode: "S1E07",
    timestamp: "14:32",
    sourceUrl: "https://example.com/clip/neon-ronin-ep7",
    problem: "The climax is four held drawings with camera pans.",
    vision: "Full sakuga exchange, 24fps on ones for the clash.",
    goalCents: 50000,
    deadline: "2027-01-31",
    references: ["https://example.com/ref.png", "https://example.com/ref-video"],
    ...overrides,
  };
}
