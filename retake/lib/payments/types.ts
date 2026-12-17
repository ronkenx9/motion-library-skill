export type HoldInput = { amountCents: number; backerId: number; requestId: number };
export type PayoutInput = { amountCents: number; creatorId: number; requestId: number };

export interface PaymentProvider {
  readonly name: string;
  /** Authorize a backer's pledge and hold it without moving money (Stripe: PaymentIntent with capture_method=manual). */
  holdPledge(input: HoldInput): Promise<{ ref: string }>;
  /** Capture a held pledge into the platform balance once the requester accepts delivery. */
  capture(ref: string, amountCents: number): Promise<{ ref: string }>;
  /** Release a hold, or refund a captured pledge, back to the backer. */
  refund(ref: string, amountCents: number): Promise<{ ref: string }>;
  /** Transfer the creator's share to their connected account (Stripe Connect: Transfer to acct_...). */
  payout(input: PayoutInput): Promise<{ ref: string }>;
}
