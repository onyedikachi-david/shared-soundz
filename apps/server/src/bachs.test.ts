import { createHmac } from "node:crypto";
import { describe, expect, test } from "bun:test";
import {
  BachsApiError,
  createBachsCheckoutGateway,
  decimalAmountToMinor,
  majorAmountToDecimal,
  parseBachsCheckoutCompletedEvent,
  parseBachsCollectionFailedEvent,
  parseBachsCollectionSucceededEvent,
  parseBachsRefundPaidEvent,
  verifyBachsWebhookSignature,
} from "./services/bachs.ts";

describe("Bachs checkout gateway", () => {
  test("creates an NGN checkout session against sandbox-api.bachs.io with card and bank_transfer", async () => {
    const requests: Array<{
      url: string;
      body: string;
      idempotencyKey: string | null;
      auth: string | null;
    }> = [];

    const gateway = createBachsCheckoutGateway({
      apiKey: "sk_sandbox_shared_soundz",
      fetch: async (url, init) => {
        const headers = new Headers(init?.headers);
        requests.push({
          url: String(url),
          body: String(init?.body),
          idempotencyKey: headers.get("idempotency-key"),
          auth: headers.get("authorization"),
        });
        return Response.json(
          {
            checkout_id: "chk_ssmc_ngn_01",
            checkout_url: "https://checkout.bachs.io/c/chk_ssmc_ngn_01",
            expires_at: "2026-12-24T20:00:00.000Z",
          },
          { status: 201 },
        );
      },
    });

    const session = await gateway.createCheckout({
      amount: 85000,
      cancelUrl: "https://sharedsoundz.com/academy/register?reference=SSMC-1&checkout=cancelled",
      currency: "NGN",
      customer: { email: "ada@example.com", name: "Ada Okafor" },
      idempotencyKey: "SSMC-1",
      metadata: { shared_soundz_reference: "SSMC-1", shared_soundz_kind: "registration" },
      reference: "SSMC-1",
      successUrl: "https://sharedsoundz.com/academy/register?reference=SSMC-1&checkout=success",
    });

    expect(session).toEqual({
      checkoutId: "chk_ssmc_ngn_01",
      checkoutUrl: "https://checkout.bachs.io/c/chk_ssmc_ngn_01",
      expiresAt: new Date("2026-12-24T20:00:00.000Z"),
    });
    expect(requests).toEqual([
      {
        url: "https://sandbox-api.bachs.io/v1/checkout-sessions",
        auth: "Bearer sk_sandbox_shared_soundz",
        idempotencyKey: "SSMC-1",
        body: JSON.stringify({
          allowed_payment_method_types: ["card", "bank_transfer"],
          billing_currency: "NGN",
          cancel_url:
            "https://sharedsoundz.com/academy/register?reference=SSMC-1&checkout=cancelled",
          customer: { email: "ada@example.com", name: "Ada Okafor" },
          expires_in_minutes: 60,
          metadata: { shared_soundz_reference: "SSMC-1", shared_soundz_kind: "registration" },
          pricing: { amount: "85000.00", currency: "NGN" },
          reference: "SSMC-1",
          success_url:
            "https://sharedsoundz.com/academy/register?reference=SSMC-1&checkout=success",
        }),
      },
    ]);
  });

  test("uses api.bachs.io for sk_live_ keys and card-only for USD", async () => {
    let seenUrl = "";
    let seenBody = "";
    const gateway = createBachsCheckoutGateway({
      apiKey: "sk_live_shared_soundz",
      fetch: async (url, init) => {
        seenUrl = String(url);
        seenBody = String(init?.body);
        return Response.json(
          {
            checkout_id: "chk_live_usd_01",
            checkout_url: "https://checkout.bachs.io/c/chk_live_usd_01",
          },
          { status: 201 },
        );
      },
    });

    await gateway.createCheckout({
      amount: 95,
      cancelUrl: "https://sharedsoundz.com/academy/register?reference=SSMC-2&checkout=cancelled",
      currency: "USD",
      customer: { email: "diaspora@example.com", name: "Kemi Ade" },
      idempotencyKey: "SSMC-2",
      metadata: { shared_soundz_reference: "SSMC-2" },
      reference: "SSMC-2",
      successUrl: "https://sharedsoundz.com/academy/register?reference=SSMC-2&checkout=success",
    });

    expect(seenUrl).toBe("https://api.bachs.io/v1/checkout-sessions");
    expect(JSON.parse(seenBody)).toMatchObject({
      allowed_payment_method_types: ["card"],
      billing_currency: "USD",
      pricing: { amount: "95.00", currency: "USD" },
    });
  });

  test("classifies 422 validation errors as non-retryable and 503/429/IDEMPOTENCY_IN_PROGRESS as retryable", async () => {
    for (const scenario of [
      { status: 422, error_code: "VALIDATION_ERROR", retryable: false },
      { status: 429, error_code: "TOO_MANY_REQUESTS", retryable: true },
      { status: 503, error_code: "CHECKOUT_UNAVAILABLE", retryable: true },
      { status: 409, error_code: "IDEMPOTENCY_IN_PROGRESS", retryable: true },
    ]) {
      const gateway = createBachsCheckoutGateway({
        apiKey: "sk_sandbox_test",
        fetch: async () =>
          Response.json(
            { error_code: scenario.error_code },
            { status: scenario.status },
          ),
      });

      await expect(
        gateway.createCheckout({
          amount: 1000,
          cancelUrl: "https://example.com/cancel",
          currency: "NGN",
          customer: { email: "a@b.com", name: "Test" },
          idempotencyKey: `ref_${scenario.status}`,
          metadata: {},
          reference: `ref_${scenario.status}`,
          successUrl: "https://example.com/success",
        }),
      ).rejects.toMatchObject({
        providerCode: scenario.error_code,
        retryable: scenario.retryable,
        status: scenario.status,
      } satisfies Partial<BachsApiError>);
    }
  });

  test("retrieves checkout session snapshot and rejects mismatched checkout IDs", async () => {
    const gateway = createBachsCheckoutGateway({
      apiKey: "sk_sandbox_test",
      fetch: async () =>
        Response.json({
          checkout_id: "chk_abc",
          status: "completed",
          payment_status: "paid",
          charge_id: "chr_999",
          amount: "85000.00",
          currency: "NGN",
          reference: "SSMC-ACAD-1",
        }),
    });

    await expect(
      gateway.retrieveCheckout({ checkoutId: "chk_abc" }),
    ).resolves.toMatchObject({
      checkoutId: "chk_abc",
      status: "completed",
      paymentStatus: "paid",
      chargeId: "chr_999",
      amountMinor: 8_500_000,
      currency: "NGN",
      reference: "SSMC-ACAD-1",
    });

    await expect(
      gateway.retrieveCheckout({ checkoutId: "chk_different" }),
    ).rejects.toMatchObject({
      providerCode: "checkout_lookup_mismatch",
    });
  });
});

describe("Bachs webhook signatures and event parsing", () => {
  test("verifies valid HMAC-SHA256 webhook signatures and rejects tampered or stale requests", () => {
    const secret = "whsec_shared_soundz_test";
    const now = new Date("2026-12-24T12:00:00.000Z");
    const ts = String(Math.floor(now.getTime() / 1000));
    const rawBody = JSON.stringify({ id: "evt_1", type: "collection.succeeded" });
    const signature = createHmac("sha256", secret)
      .update(`${ts}.${rawBody}`, "utf8")
      .digest("hex");

    expect(
      verifyBachsWebhookSignature({
        now,
        rawBody,
        secret,
        signatureHeader: signature,
        timestampHeader: ts,
      }),
    ).toBe(true);

    // Tampered body fails
    expect(
      verifyBachsWebhookSignature({
        now,
        rawBody: `${rawBody} `,
        secret,
        signatureHeader: signature,
        timestampHeader: ts,
      }),
    ).toBe(false);

    // Stale timestamp outside 300s window fails
    const staleTs = String(Math.floor(now.getTime() / 1000) - 400);
    const staleSig = createHmac("sha256", secret)
      .update(`${staleTs}.${rawBody}`, "utf8")
      .digest("hex");
    expect(
      verifyBachsWebhookSignature({
        now,
        rawBody,
        secret,
        signatureHeader: staleSig,
        timestampHeader: staleTs,
      }),
    ).toBe(false);
  });

  test("parses collection.succeeded with customer fee bearer and settlement amounts", () => {
    const parsed = parseBachsCollectionSucceededEvent({
      id: "evt_col_01",
      type: "collection.succeeded",
      created_at: "2026-12-24T12:00:00.000Z",
      data: {
        charge_id: "chr_01",
        checkout_id: "chk_01",
        status: "SUCCEEDED",
        amount: "86500.00",
        processing_fee: "1500.00",
        fee_bearer: "customer",
        currency: "NGN",
        metadata: { shared_soundz_reference: "SSMC-ACAD-1" },
      },
    });
    expect(parsed).toMatchObject({
      eventId: "evt_col_01",
      providerChargeId: "chr_01",
      providerCheckoutId: "chk_01",
      reference: "SSMC-ACAD-1",
      amountMinor: 8_500_000,
      currency: "NGN",
    });
  });

  test("parses checkout.completed, collection.failed, and refund.paid events", () => {
    expect(
      parseBachsCheckoutCompletedEvent({
        id: "evt_chk_01",
        type: "checkout.completed",
        created_at: "2026-12-24T12:01:00.000Z",
        data: {
          checkout_id: "chk_02",
          payment_status: "paid",
          charge_id: "chr_02",
          amount: "95.00",
          currency: "USD",
        },
      }),
    ).toMatchObject({
      providerCheckoutId: "chk_02",
      paymentPaid: true,
      amountMinor: 9500,
      currency: "USD",
    });

    expect(
      parseBachsCollectionFailedEvent({
        id: "evt_fail_01",
        type: "collection.failed",
        created_at: "2026-12-24T12:02:00.000Z",
        data: {
          checkout_id: "chk_03",
          failure_reason: "insufficient_funds",
        },
      }),
    ).toMatchObject({
      providerCheckoutId: "chk_03",
      reason: "insufficient_funds",
    });

    expect(
      parseBachsRefundPaidEvent({
        id: "evt_ref_01",
        type: "refund.paid",
        created_at: "2026-12-24T12:03:00.000Z",
        data: {
          charge_id: "chr_01",
          refund_id: "ref_01",
          refunded_amount: "85000.00",
          status: "paid",
        },
      }),
    ).toMatchObject({
      providerChargeId: "chr_01",
      providerRefundId: "ref_01",
      refundedAmountMinor: 8_500_000,
    });

    expect(majorAmountToDecimal(85000)).toBe("85000.00");
    expect(decimalAmountToMinor("85000.00")).toBe(8_500_000);
  });
});
