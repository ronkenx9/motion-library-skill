import { config } from "../config";
import { MockPaymentProvider } from "./mock";
import { StripeConnectProvider } from "./stripe";
import type { PaymentProvider } from "./types";

let provider: PaymentProvider | null = null;

export function payments(): PaymentProvider {
  if (provider) return provider;
  provider = config.paymentProvider === "stripe" ? new StripeConnectProvider() : new MockPaymentProvider();
  return provider;
}

export function setPaymentProvider(p: PaymentProvider) {
  provider = p;
}

export type { PaymentProvider } from "./types";
