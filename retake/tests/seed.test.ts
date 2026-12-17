import { describe, expect, it } from "vitest";
import { one } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { freshMarket } from "./helpers";

describe("demo seed", () => {
  it("builds every lifecycle state with a balanced ledger", async () => {
    freshMarket();
    await ensureSeeded();
    const states = one<{ s: string }>("SELECT group_concat(DISTINCT status) AS s FROM requests")!.s.split(",").sort();
    expect(states).toEqual(["completed", "delivered", "disputed", "funding", "in_production"]);
    const sum = (kind: string) => one<{ s: number }>("SELECT COALESCE(SUM(amount_cents),0) AS s FROM ledger WHERE kind = ?", kind)!.s;
    expect(sum("capture")).toBe(sum("fee") + sum("payout"));
    expect(sum("payout")).toBe(29700);
  });
});
