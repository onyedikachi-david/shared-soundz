import type { Currency, PaymentProvider } from "@shared-soundz/core";
import {
  BachsApiError,
  createBachsApi,
  createBachsCheckoutGateway,
  type BachsApi,
  type BachsCheckoutGateway,
  type BachsFetch,
} from "./bachs.ts";

export interface BachsRuntimeConfig {
  apiKey?: string;
  webhookSecret?: string;
  fetch?: BachsFetch;
  /** When false, only a live key can take payments. Defaults to true for local development. */
  allowSandbox?: boolean;
}

export class PaymentsUnavailableError extends Error {
  constructor() {
    super("Online payment is not available right now. Please contact us to complete your purchase.");
  }
}

export interface InitializePaymentInput {
  reference: string;
  amount: number;
  currency: Currency;
  email: string;
  customerName: string;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
}

export interface InitializedPayment {
  mode: "live" | "sandbox";
  provider: PaymentProvider;
  reference: string;
  checkoutId: string | null;
  checkoutUrl: string | null;
  expiresAt: string | null;
}

export interface VerifyPaymentResult {
  verified: boolean;
  pending?: boolean;
  gatewayReference: string;
  reason?: string;
}

export function createPaymentService(config: BachsRuntimeConfig = {}) {
  const resolveApiKey = () =>
    (config.apiKey !== undefined ? config.apiKey : process.env.BACHS_API_KEY)?.trim() || "";

  const resolveWebhookSecret = () =>
    (config.webhookSecret !== undefined
      ? config.webhookSecret
      : process.env.BACHS_WEBHOOK_SECRET
    )?.trim() || "";

  const getGateway = (): BachsCheckoutGateway | null => {
    const apiKey = resolveApiKey();
    const allowSandbox = config.allowSandbox ?? true;
    if (!apiKey) {
      if (!allowSandbox) throw new PaymentsUnavailableError();
      return null;
    }
    const gateway = createBachsCheckoutGateway({
      apiKey,
      fetch: config.fetch,
    });
    if (!gateway.isLiveKey && !allowSandbox) throw new PaymentsUnavailableError();
    return gateway;
  };

  return {
    isBachsConfigured: (): boolean => resolveApiKey().length > 0,
    /** For paying teachers. Null when no key is set, or only a test key on the live site. */
    getApi: (): BachsApi | null => {
      const apiKey = resolveApiKey();
      if (!apiKey) return null;
      const api = createBachsApi({ apiKey, fetch: config.fetch });
      return api.isLiveKey || (config.allowSandbox ?? true) ? api : null;
    },
    getWebhookSecret: (): string => resolveWebhookSecret(),

    initializePayment: async (
      input: InitializePaymentInput,
    ): Promise<InitializedPayment> => {
      const gateway = getGateway();
      if (gateway) {
        const session = await gateway.createCheckout({
          amount: input.amount,
          cancelUrl: input.cancelUrl,
          currency: input.currency,
          customer: {
            email: input.email,
            name: input.customerName,
          },
          idempotencyKey: input.reference,
          metadata: {
            shared_soundz_reference: input.reference,
            ...(input.metadata ?? {}),
          },
          reference: input.reference,
          successUrl: input.successUrl,
        });

        return {
          mode: gateway.isLiveKey ? "live" : "sandbox",
          provider: "bachs",
          reference: input.reference,
          checkoutId: session.checkoutId,
          checkoutUrl: session.checkoutUrl,
          expiresAt: session.expiresAt ? session.expiresAt.toISOString() : null,
        };
      }

      // Built-in local sandbox checkout when BACHS_API_KEY is not configured
      return {
        mode: "sandbox",
        provider: "bachs",
        reference: input.reference,
        checkoutId: null,
        checkoutUrl: null,
        expiresAt: null,
      };
    },

    verifyPayment: async (input: {
      reference: string;
      providerCheckoutId: string;
      expectedAmount: number;
      expectedCurrency: Currency;
      sandboxOutcome?: "paid" | "failed";
    }): Promise<VerifyPaymentResult> => {
      const gateway = getGateway();
      if (gateway) {
        if (!input.providerCheckoutId) {
          return {
            verified: false,
            gatewayReference: "",
            reason: "Missing Bachs checkout session identifier for verification.",
          };
        }

        const snapshot = await gateway.retrieveCheckout({
          checkoutId: input.providerCheckoutId,
        });

        const status = snapshot.status.toLowerCase();
        const paymentStatus = snapshot.paymentStatus?.toLowerCase() ?? null;
        const isPaid =
          status === "completed" &&
          (paymentStatus === null ||
            paymentStatus === "paid" ||
            paymentStatus === "succeeded" ||
            paymentStatus === "accepted");

        if (isPaid) {
          const expectedMinor = Math.round(input.expectedAmount * 100);
          if (
            snapshot.currency !== null &&
            snapshot.currency !== input.expectedCurrency
          ) {
            return {
              verified: false,
              gatewayReference: "",
              reason: "Payment currency did not match the expected order currency.",
            };
          }
          if (
            snapshot.amountMinor !== null &&
            snapshot.amountMinor < expectedMinor
          ) {
            return {
              verified: false,
              gatewayReference: "",
              reason: "Paid amount was lower than the expected total.",
            };
          }
          return {
            verified: true,
            gatewayReference: snapshot.chargeId ?? snapshot.checkoutId,
          };
        }

        if (
          status === "open" ||
          status === "pending" ||
          status === "processing"
        ) {
          return {
            verified: false,
            pending: true,
            gatewayReference: "",
            reason: "Payment is still awaiting confirmation from Bachs.",
          };
        }

        return {
          verified: false,
          gatewayReference: "",
          reason: `Bachs checkout session ended with status "${snapshot.status}".`,
        };
      }

      // Built-in local sandbox verification when BACHS_API_KEY is not configured
      if (input.sandboxOutcome === "failed") {
        return {
          verified: false,
          gatewayReference: "",
          reason: "Simulated payment failure",
        };
      }
      return {
        verified: true,
        gatewayReference: `SANDBOX-BACHS-${Date.now().toString(36).toUpperCase()}`,
      };
    },
  };
}

export { BachsApiError };
