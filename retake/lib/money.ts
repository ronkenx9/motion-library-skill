export function formatMoney(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}

export function parseDollarsToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const cleaned = String(input).replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export function splitPayout(grossCents: number, feeBps: number) {
  if (!Number.isInteger(grossCents) || grossCents < 0) throw new Error("gross must be a non-negative integer of cents");
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10000) throw new Error("fee must be between 0 and 10000 basis points");
  const feeCents = Math.round((grossCents * feeBps) / 10000);
  return { grossCents, feeCents, creatorCents: grossCents - feeCents };
}

export function fundingProgress(pledgedCents: number, goalCents: number) {
  if (goalCents <= 0) return 1;
  return Math.max(0, pledgedCents / goalCents);
}
