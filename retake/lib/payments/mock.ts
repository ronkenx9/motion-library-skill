import crypto from "node:crypto";
import type { PaymentProvider } from "./types";

const id = (prefix: string) => `${prefix}_mock_${crypto.randomBytes(6).toString("hex")}`;

export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";
  readonly calls: { op: string; ref: string; amountCents: number }[] = [];

  async holdPledge({ amountCents }: { amountCents: number }) {
    const ref = id("hold");
    this.calls.push({ op: "hold", ref, amountCents });
    return { ref };
  }

  async capture(ref: string, amountCents: number) {
    this.calls.push({ op: "capture", ref, amountCents });
    return { ref: id("ch") };
  }

  async refund(ref: string, amountCents: number) {
    this.calls.push({ op: "refund", ref, amountCents });
    return { ref: id("re") };
  }

  async payout({ amountCents }: { amountCents: number }) {
    const ref = id("tr");
    this.calls.push({ op: "payout", ref, amountCents });
    return { ref };
  }
}
