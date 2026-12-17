function num(value: string | undefined, fallback: number) {
  const n = Number(value);
  return Number.isFinite(n) && value !== undefined && value !== "" ? n : fallback;
}

export const config = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "Retake",
  modelLabel: process.env.NEXT_PUBLIC_MODEL_LABEL ?? "Clean 4.5",
  modelStage: process.env.NEXT_PUBLIC_MODEL_STAGE ?? "preview",
  currency: "USD",
  platformFeeBps: num(process.env.PLATFORM_FEE_BPS, 1000),
  minPledgeCents: num(process.env.MIN_PLEDGE_CENTS, 100),
  minGoalCents: num(process.env.MIN_GOAL_CENTS, 2500),
  autoAcceptDays: num(process.env.AUTO_ACCEPT_DAYS, 3),
  paymentProvider: process.env.PAYMENT_PROVIDER ?? "mock",
  dbPath: process.env.DB_PATH ?? "data/retake.db",
  scoring: {
    ratingWeight: num(process.env.SCORE_RATING_WEIGHT, 0.45),
    experienceWeight: num(process.env.SCORE_EXPERIENCE_WEIGHT, 0.3),
    priceWeight: num(process.env.SCORE_PRICE_WEIGHT, 0.25),
    newCreatorRating: 3.5,
    experienceSaturation: 20,
  },
};

export type AppConfig = typeof config;
