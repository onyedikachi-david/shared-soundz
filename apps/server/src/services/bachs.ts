import { createHmac, timingSafeEqual } from "node:crypto";
import type { Currency } from "@shared-soundz/core";

export type BachsFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export type BachsPaymentMethodType = "bank_transfer" | "card" | "mobile_money";

export type BachsCheckoutGateway = ReturnType<
  typeof createBachsCheckoutGateway
>;

export class BachsApiError extends Error {
  constructor(
    readonly status: number | null,
    readonly retryable: boolean,
    readonly providerCode: string | null = null,
  ) {
    super("The Bachs payment request could not be completed.");
    this.name = "BachsApiError";
  }
}

export type BachsCheckoutSession = Readonly<{
  checkoutId: string;
  checkoutUrl: string;
  expiresAt: Date | null;
}>;

export type BachsCheckoutSnapshot = Readonly<{
  amountMinor: number | null;
  chargeId: string | null;
  checkoutId: string;
  currency: Currency | null;
  metadata: Record<string, unknown>;
  paymentStatus: string | null;
  reference: string | null;
  status: string;
}>;

export type ParsedBachsCollectionSucceededEvent = Readonly<{
  amountMinor: number;
  currency: Currency;
  eventCreatedAt: Date;
  eventId: string;
  metadata: Record<string, unknown>;
  providerChargeId: string;
  providerCheckoutId: string | null;
  reference: string | null;
}>;

export type ParsedBachsCheckoutCompletedEvent = Readonly<{
  amountMinor: number | null;
  currency: Currency | null;
  eventCreatedAt: Date;
  eventId: string;
  metadata: Record<string, unknown>;
  paymentPaid: boolean;
  providerChargeId: string | null;
  providerCheckoutId: string;
  reference: string | null;
}>;

export type ParsedBachsCollectionFailedEvent = Readonly<{
  eventCreatedAt: Date;
  eventId: string;
  metadata: Record<string, unknown>;
  providerCheckoutId: string | null;
  reason: string | null;
  reference: string | null;
}>;

export type ParsedBachsRefundPaidEvent = Readonly<{
  eventCreatedAt: Date;
  eventId: string;
  providerChargeId: string;
  providerRefundId: string;
  refundedAmountMinor: number;
}>;

const MONEY_DECIMAL_REGEX = /^\d+\.\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : null;
}

function asCurrency(value: unknown): Currency | null {
  return value === "NGN" || value === "USD" ? value : null;
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function parseIsoDate(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function majorAmountToDecimal(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Invalid money amount");
  }
  return amount.toFixed(2);
}

export function decimalAmountToMinor(value: string): number {
  if (!MONEY_DECIMAL_REGEX.test(value)) {
    throw new Error("Invalid money amount");
  }
  const [whole, fraction] = value.split(".") as [string, string];
  const minor =
    Number.parseInt(whole, 10) * 100 + Number.parseInt(fraction, 10);
  if (!Number.isSafeInteger(minor)) {
    throw new Error("Money amount is too large");
  }
  return minor;
}

async function bachsErrorCode(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (isRecord(body)) {
      const code = asNonEmptyString(body.error_code);
      if (code) return code;
    }
    return `http_${response.status}`;
  } catch {
    return `http_${response.status}`;
  }
}

async function bachsResponseError(response: Response): Promise<BachsApiError> {
  const providerCode = await bachsErrorCode(response);
  return new BachsApiError(
    response.status,
    response.status === 429 ||
      response.status >= 500 ||
      providerCode === "IDEMPOTENCY_IN_PROGRESS" ||
      providerCode === "account_write_in_progress",
    providerCode,
  );
}

export function getBachsBaseUrl(apiKey: string): string {
  return apiKey.startsWith("sk_live_")
    ? "https://api.bachs.io"
    : "https://sandbox-api.bachs.io";
}

export type BachsApi = ReturnType<typeof createBachsApi>;

/** Plain calls to Bachs. `account` acts as one of the school's sub accounts. */
export function createBachsApi(input: { apiKey: string; fetch?: BachsFetch }) {
  const fetchFn = input.fetch ?? globalThis.fetch;
  const baseUrl = getBachsBaseUrl(input.apiKey);
  return {
    isLiveKey: input.apiKey.startsWith("sk_live_"),
    async request(
      method: "GET" | "POST",
      path: string,
      options: { account?: string; body?: unknown; idempotencyKey?: string } = {},
    ): Promise<Record<string, unknown>> {
      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${input.apiKey}`,
            ...(options.body === undefined ? {} : { "content-type": "application/json" }),
            ...(options.account ? { "x-account-id": options.account } : {}),
            ...(options.idempotencyKey ? { "idempotency-key": options.idempotencyKey } : {}),
          },
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        throw new BachsApiError(null, true, "network_error");
      }
      if (!response.ok) throw await bachsResponseError(response);
      const payload: unknown = await response.json().catch(() => undefined);
      if (!isRecord(payload)) throw new BachsApiError(response.status, true, "invalid_response");
      return payload;
    },
  };
}

export function createBachsCheckoutGateway(input: {
  apiKey: string;
  fetch?: BachsFetch;
}) {
  const fetchFn = input.fetch ?? globalThis.fetch;
  const baseUrl = getBachsBaseUrl(input.apiKey);

  return {
    baseUrl,
    isLiveKey: input.apiKey.startsWith("sk_live_"),

    createCheckout: async (checkout: {
      allowedPaymentMethodTypes?: readonly BachsPaymentMethodType[];
      amount: number;
      cancelUrl: string;
      currency: Currency;
      customer: { email: string; name: string };
      idempotencyKey: string;
      metadata: Record<string, string>;
      reference: string;
      successUrl: string;
    }): Promise<BachsCheckoutSession> => {
      const allowedPaymentMethodTypes =
        checkout.allowedPaymentMethodTypes ??
        (checkout.currency === "NGN" ? ["card", "bank_transfer"] : ["card"]);

      const body = JSON.stringify({
        allowed_payment_method_types: allowedPaymentMethodTypes,
        billing_currency: checkout.currency,
        cancel_url: checkout.cancelUrl,
        customer: checkout.customer,
        expires_in_minutes: 60,
        metadata: checkout.metadata,
        pricing: {
          amount: majorAmountToDecimal(checkout.amount),
          currency: checkout.currency,
        },
        reference: checkout.reference,
        success_url: checkout.successUrl,
      });

      try {
        const response = await fetchFn(`${baseUrl}/v1/checkout-sessions`, {
          body,
          headers: {
            authorization: `Bearer ${input.apiKey}`,
            "content-type": "application/json",
            "idempotency-key": checkout.idempotencyKey,
          },
          method: "POST",
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw await bachsResponseError(response);

        const payload = await response.json().catch(() => undefined);
        if (!isRecord(payload)) {
          throw new BachsApiError(
            response.status,
            true,
            "invalid_checkout_response",
          );
        }

        const checkoutId =
          asNonEmptyString(payload.checkout_id) ?? asNonEmptyString(payload.id);
        const checkoutUrl = payload.checkout_url;
        if (!checkoutId || !isHttpsUrl(checkoutUrl)) {
          throw new BachsApiError(
            response.status,
            true,
            "invalid_checkout_response",
          );
        }

        const expiresAt =
          payload.expires_at === undefined || payload.expires_at === null
            ? null
            : parseIsoDate(payload.expires_at);
        if (
          payload.expires_at !== undefined &&
          payload.expires_at !== null &&
          !expiresAt
        ) {
          throw new BachsApiError(
            response.status,
            true,
            "invalid_checkout_response",
          );
        }

        return {
          checkoutId,
          checkoutUrl,
          expiresAt,
        };
      } catch (error) {
        if (error instanceof BachsApiError) throw error;
        throw new BachsApiError(null, true, "network_error");
      }
    },

    retrieveCheckout: async (query: {
      checkoutId: string;
    }): Promise<BachsCheckoutSnapshot> => {
      try {
        const response = await fetchFn(
          `${baseUrl}/v1/checkout-sessions/${encodeURIComponent(query.checkoutId)}`,
          {
            headers: { authorization: `Bearer ${input.apiKey}` },
            method: "GET",
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (!response.ok) throw await bachsResponseError(response);

        const payload = await response.json().catch(() => undefined);
        if (!isRecord(payload)) {
          throw new BachsApiError(
            response.status,
            false,
            "invalid_checkout_response",
          );
        }

        const checkoutId =
          asNonEmptyString(payload.checkout_id) ?? asNonEmptyString(payload.id);
        const status = asNonEmptyString(payload.status);
        if (!checkoutId || !status) {
          throw new BachsApiError(
            response.status,
            false,
            "invalid_checkout_response",
          );
        }
        if (checkoutId !== query.checkoutId) {
          throw new BachsApiError(
            response.status,
            false,
            "checkout_lookup_mismatch",
          );
        }

        const rawAmount = extractSettledAmountMinor(payload);
        const currency =
          asCurrency(payload.settlement_currency) ??
          asCurrency(payload.currency) ??
          asCurrency(payload.billing_currency);
        const chargeId =
          asNonEmptyString(payload.charge_id) ??
          asNonEmptyString(payload.collection_id);
        const paymentStatus = asNonEmptyString(payload.payment_status);
        const reference = asNonEmptyString(payload.reference);
        const metadata = isRecord(payload.metadata) ? payload.metadata : {};

        return {
          amountMinor: rawAmount,
          chargeId,
          checkoutId,
          currency,
          metadata,
          paymentStatus,
          reference,
          status: status.toLowerCase(),
        };
      } catch (error) {
        if (error instanceof BachsApiError) throw error;
        throw new BachsApiError(null, true, "network_error");
      }
    },
  };
}

function extractSettledAmountMinor(data: Record<string, unknown>): number | null {
  const settlementAmount = asNonEmptyString(data.settlement_amount);
  const settlementCurrency = asCurrency(data.settlement_currency);
  if (Boolean(settlementAmount) !== Boolean(settlementCurrency)) {
    return null;
  }
  if (settlementAmount) {
    if (!MONEY_DECIMAL_REGEX.test(settlementAmount)) return null;
    return decimalAmountToMinor(settlementAmount);
  }

  const amountStr = asNonEmptyString(data.amount);
  if (!amountStr || !MONEY_DECIMAL_REGEX.test(amountStr)) {
    return null;
  }
  const totalMinor = decimalAmountToMinor(amountStr);
  const processingFeeStr = asNonEmptyString(data.processing_fee);
  if (processingFeeStr && !MONEY_DECIMAL_REGEX.test(processingFeeStr)) {
    return null;
  }
  const processingFeeMinor = processingFeeStr
    ? decimalAmountToMinor(processingFeeStr)
    : 0;
  const amountMinor =
    data.fee_bearer === "customer"
      ? totalMinor - processingFeeMinor
      : totalMinor;
  return amountMinor >= 0 ? amountMinor : null;
}

export function parseBachsCollectionSucceededEvent(
  value: unknown,
): ParsedBachsCollectionSucceededEvent | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type !== "collection.succeeded") return undefined;
  const eventId = asNonEmptyString(value.id);
  const eventCreatedAt = parseIsoDate(value.created_at);
  if (!eventId?.startsWith("evt_") || !eventCreatedAt) return undefined;

  const data = value.data;
  if (!isRecord(data)) return undefined;

  const status = asNonEmptyString(data.status);
  if (status !== "ACCEPTED" && status !== "SUCCEEDED") return undefined;

  const providerChargeId = asNonEmptyString(data.charge_id);
  if (!providerChargeId) return undefined;

  const currency =
    asCurrency(data.settlement_currency) ?? asCurrency(data.currency);
  const amountMinor = extractSettledAmountMinor(data);
  if (!currency || amountMinor === null) return undefined;

  const metadata = isRecord(data.metadata) ? data.metadata : {};
  const providerCheckoutId = asNonEmptyString(data.checkout_id);
  const reference =
    asNonEmptyString(data.reference) ??
    asNonEmptyString(metadata.shared_soundz_reference);

  return {
    amountMinor,
    currency,
    eventCreatedAt,
    eventId,
    metadata,
    providerChargeId,
    providerCheckoutId,
    reference,
  };
}

export function parseBachsCheckoutCompletedEvent(
  value: unknown,
): ParsedBachsCheckoutCompletedEvent | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type !== "checkout.completed") return undefined;
  const eventId = asNonEmptyString(value.id);
  const eventCreatedAt = parseIsoDate(value.created_at);
  if (!eventId?.startsWith("evt_") || !eventCreatedAt) return undefined;

  const data = value.data;
  if (!isRecord(data)) return undefined;

  const providerCheckoutId =
    asNonEmptyString(data.checkout_id) ?? asNonEmptyString(data.id);
  if (!providerCheckoutId) return undefined;

  const paymentStatus = asNonEmptyString(data.payment_status)?.toLowerCase();
  const status = asNonEmptyString(data.status)?.toLowerCase();
  const paymentPaid =
    paymentStatus === "paid" ||
    paymentStatus === "succeeded" ||
    paymentStatus === "accepted" ||
    (paymentStatus === undefined && status === "completed");

  const amountMinor = extractSettledAmountMinor(data);
  const currency =
    asCurrency(data.settlement_currency) ??
    asCurrency(data.currency) ??
    asCurrency(data.billing_currency);
  const metadata = isRecord(data.metadata) ? data.metadata : {};
  const reference =
    asNonEmptyString(data.reference) ??
    asNonEmptyString(metadata.shared_soundz_reference);

  return {
    amountMinor,
    currency,
    eventCreatedAt,
    eventId,
    metadata,
    paymentPaid,
    providerChargeId: asNonEmptyString(data.charge_id),
    providerCheckoutId,
    reference,
  };
}

export function parseBachsCollectionFailedEvent(
  value: unknown,
): ParsedBachsCollectionFailedEvent | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type !== "collection.failed") return undefined;
  const eventId = asNonEmptyString(value.id);
  const eventCreatedAt = parseIsoDate(value.created_at);
  if (!eventId?.startsWith("evt_") || !eventCreatedAt) return undefined;

  const data = value.data;
  if (!isRecord(data)) return undefined;

  const metadata = isRecord(data.metadata) ? data.metadata : {};
  const providerCheckoutId = asNonEmptyString(data.checkout_id);
  const reference =
    asNonEmptyString(data.reference) ??
    asNonEmptyString(metadata.shared_soundz_reference);
  if (!providerCheckoutId && !reference) return undefined;

  return {
    eventCreatedAt,
    eventId,
    metadata,
    providerCheckoutId,
    reason:
      asNonEmptyString(data.failure_reason) ??
      asNonEmptyString(data.reason) ??
      asNonEmptyString(data.status),
    reference,
  };
}

export function parseBachsRefundPaidEvent(
  value: unknown,
): ParsedBachsRefundPaidEvent | undefined {
  if (!isRecord(value)) return undefined;
  if (value.type !== "refund.paid") return undefined;
  const eventId = asNonEmptyString(value.id);
  const eventCreatedAt = parseIsoDate(value.created_at);
  if (!eventId?.startsWith("evt_") || !eventCreatedAt) return undefined;

  const data = value.data;
  if (!isRecord(data)) return undefined;

  const providerChargeId = asNonEmptyString(data.charge_id);
  const providerRefundId = asNonEmptyString(data.refund_id);
  const refundedAmount = asNonEmptyString(data.refunded_amount);
  if (
    !providerChargeId ||
    !providerRefundId ||
    !refundedAmount ||
    !MONEY_DECIMAL_REGEX.test(refundedAmount) ||
    data.status !== "paid"
  ) {
    return undefined;
  }

  return {
    eventCreatedAt,
    eventId,
    providerChargeId,
    providerRefundId,
    refundedAmountMinor: decimalAmountToMinor(refundedAmount),
  };
}

export function verifyBachsWebhookSignature(input: {
  now?: Date;
  rawBody: string;
  secret: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  toleranceSeconds?: number;
}): boolean {
  if (!input.timestampHeader || !input.signatureHeader) return false;
  if (!/^\d+$/.test(input.timestampHeader)) return false;
  if (!/^[a-fA-F0-9]{64}$/.test(input.signatureHeader)) return false;

  const timestamp = Number.parseInt(input.timestampHeader, 10);
  const nowSeconds = Math.floor((input.now ?? new Date()).getTime() / 1_000);
  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(nowSeconds - timestamp) > (input.toleranceSeconds ?? 300)
  ) {
    return false;
  }

  const expected = createHmac("sha256", input.secret)
    .update(`${input.timestampHeader}.${input.rawBody}`, "utf8")
    .digest();
  const provided = Buffer.from(input.signatureHeader, "hex");
  return (
    provided.length === expected.length && timingSafeEqual(expected, provided)
  );
}
