import { describe, expect, it } from "vitest";
import { formatMoney, fundingProgress, parseDollarsToCents, splitPayout } from "@/lib/money";

describe("splitPayout", () => {
  it("takes a 10% fee and gives the rest to the creator", () => {
    expect(splitPayout(50000, 1000)).toEqual({ grossCents: 50000, feeCents: 5000, creatorCents: 45000 });
  });

  it("never loses or invents a cent when rounding", () => {
    for (const gross of [1, 7, 99, 101, 12345, 99999]) {
      for (const bps of [0, 250, 1000, 1250, 3333]) {
        const s = splitPayout(gross, bps);
        expect(s.feeCents + s.creatorCents).toBe(gross);
        expect(Number.isInteger(s.feeCents)).toBe(true);
      }
    }
  });

  it("rejects fractional cents and invalid fees", () => {
    expect(() => splitPayout(10.5, 1000)).toThrow();
    expect(() => splitPayout(-1, 1000)).toThrow();
    expect(() => splitPayout(100, 10001)).toThrow();
  });
});

describe("parseDollarsToCents", () => {
  it("parses dollar strings without float drift", () => {
    expect(parseDollarsToCents("19.99")).toBe(1999);
    expect(parseDollarsToCents("$1,250")).toBe(125000);
    expect(parseDollarsToCents("0.1")).toBe(10);
    expect(parseDollarsToCents("12.345")).toBeNull();
    expect(parseDollarsToCents("abc")).toBeNull();
    expect(parseDollarsToCents("-5")).toBeNull();
  });
});

describe("display helpers", () => {
  it("formats and measures progress", () => {
    expect(formatMoney(125000)).toBe("$1,250");
    expect(formatMoney(1999)).toBe("$19.99");
    expect(fundingProgress(25000, 50000)).toBe(0.5);
    expect(fundingProgress(75000, 50000)).toBe(1.5);
  });
});
