import type { HoldInput, PaymentProvider, PayoutInput } from "./types";

/**
 * Placeholder for Stripe Connect (test mode first). Not wired up in the MVP.
 * Mapping when implemented:
 * - holdPledge: PaymentIntent { amount, currency, capture_method: "manual" } confirmed with the backer's card.
 *   Card authorizations expire after ~7 days, so long campaigns need SetupIntent + off-session charge at capture time.
 * - capture: paymentIntents.capture(ref, { amount_to_capture }).
 * - refund: paymentIntents.cancel(ref) while uncaptured, refunds.create({ payment_intent: ref }) after.
 * - payout: transfers.create({ amount, currency, destination: creator.stripe_account_id, transfer_group: `request_${id}` }).
 */
export class StripeConnectProvider implements PaymentProvider {
  readonly name = "stripe";

  constructor() {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set");
  }

  private notReady(): never {
    throw new Error("Stripe Connect provider is not implemented in the MVP; set PAYMENT_PROVIDER=mock");
  }

  async holdPledge(_input: HoldInput): Promise<{ ref: string }> {
    return this.notReady();
  }
  async capture(_ref: string, _amountCents: number): Promise<{ ref: string }> {
    return this.notReady();
  }
  async refund(_ref: string, _amountCents: number): Promise<{ ref: string }> {
    return this.notReady();
  }
  async payout(_input: PayoutInput): Promise<{ ref: string }> {
    return this.notReady();
  }
}
