import { createHmac } from "node:crypto";
import { describe, expect, it } from "bun:test";
import { createApp } from "./create-app.ts";

function signBachsWebhook(secret: string, body: string, nowSeconds = Math.floor(Date.now() / 1000)) {
  const timestamp = String(nowSeconds);
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`, "utf8")
    .digest("hex");
  return {
    "content-type": "application/json",
    "x-bachs-signature": signature,
    "x-bachs-timestamp": timestamp,
  };
}

describe("Shared Soundz API", async () => {
  const app = await createApp({ dbPath: ":memory:", bachs: { apiKey: "", webhookSecret: "" } });

  it("returns health and seeded bootstrap data", async () => {
    const health = await app.handle(new Request("http://localhost/healthz"));
    expect(health.status).toBe(200);

    const res = await app.handle(new Request("http://localhost/api/bootstrap"));
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      programmes: unknown[];
      products: unknown[];
      faqs: unknown[];
    };
    expect(data.programmes.length).toBe(6);
    expect(data.products.length).toBeGreaterThanOrEqual(8);
    expect(data.faqs.length).toBeGreaterThanOrEqual(5);
  });

  it("does NOT confirm student registration until payment is verified", async () => {
    const regRes = await app.handle(
      new Request("http://localhost/api/registrations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          programmeId: "prog_piano_beginner",
          fullName: "Tunde Bakare",
          email: "tunde@example.com",
          phone: "+2348091234567",
          country: "Nigeria",
          timezone: "Africa/Lagos",
          previousExperience: "Complete beginner",
          preferredDays: "Tuesday & Thursday",
          preferredTime: "6:00 PM WAT",
          currency: "NGN",
          paymentProvider: "bachs",
        }),
      }),
    );
    expect(regRes.status).toBe(200);
    const created = (await regRes.json()) as {
      reference: string;
      paymentStatus: string;
      enrolmentStatus: string;
      payment: { provider: string; mode: string; checkoutUrl: string | null };
    };
    expect(created.paymentStatus).toBe("pending");
    expect(created.enrolmentStatus).toBe("awaiting_payment");
    expect(created.payment.provider).toBe("bachs");
    expect(created.payment.mode).toBe("sandbox");
    expect(created.payment.checkoutUrl).toBeNull();

    // Failed payment keeps enrolment unconfirmed
    const failRes = await app.handle(
      new Request("http://localhost/api/payments/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reference: created.reference,
          sandboxOutcome: "failed",
        }),
      }),
    );
    expect(failRes.status).toBe(402);

    // Verified payment confirms enrolment
    const okRes = await app.handle(
      new Request("http://localhost/api/payments/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reference: created.reference,
          sandboxOutcome: "paid",
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const verified = (await okRes.json()) as { status: string };
    expect(verified.status).toBe("paid");
  });

  it("protects admin routes and allows authenticated admin login", async () => {
    const unauth = await app.handle(new Request("http://localhost/api/admin/overview"));
    expect(unauth.status).toBe(403);

    const loginRes = await app.handle(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "admin@sharedsoundz.com",
          password: "SoundzAdmin2026!",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    const setCookie = loginRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("ssmc_session=");

    const cookieHeader = setCookie.split(";")[0] ?? "";
    const overview = await app.handle(
      new Request("http://localhost/api/admin/overview", {
        headers: { cookie: cookieHeader },
      }),
    );
    expect(overview.status).toBe(200);
    const data = (await overview.json()) as { metrics: { confirmedEnrolments: number } };
    expect(data.metrics.confirmedEnrolments).toBe(1);
  });

  it("answers grounded AI assistant queries using approved prices and never invents info", async () => {
    const res = await app.handle(
      new Request("http://localhost/api/assistant/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "How much are beginner piano lessons?" }),
      }),
    );
    expect(res.status).toBe(200);
    const reply = (await res.json()) as { answer: string; grounded: boolean };
    expect(reply.grounded).toBe(true);
    expect(reply.answer).toContain("85,000");
    expect(reply.answer).toContain("$95");

    const unknown = await app.handle(
      new Request("http://localhost/api/assistant/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message: "Do you sell submarines?" }),
      }),
    );
    const unknownReply = (await unknown.json()) as { grounded: boolean; answer: string };
    expect(unknownReply.grounded).toBe(false);
    expect(unknownReply.answer).toContain("hello@sharedsoundz.com");
  });

  it("creates Bachs checkout sessions and reconciles signed webhooks idempotently", async () => {
    const webhookSecret = "whsec_test_shared_soundz_123";
    let retrievedCheckoutStatus = "open";
    let checkoutCounter = 0;

    const bachsApp = await createApp({
      dbPath: ":memory:",
      bachs: {
        apiKey: "sk_sandbox_shared_soundz_live_flow",
        webhookSecret,
        fetch: async (url, init) => {
          const urlStr = String(url);
          if (init?.method === "POST" && urlStr.endsWith("/v1/checkout-sessions")) {
            checkoutCounter += 1;
            const id = `chk_test_${checkoutCounter}`;
            return Response.json(
              {
                checkout_id: id,
                checkout_url: `https://checkout.bachs.io/c/${id}`,
                expires_at: "2026-12-25T12:00:00.000Z",
              },
              { status: 201 },
            );
          }
          if (init?.method === "GET" && urlStr.includes("/v1/checkout-sessions/")) {
            const checkoutId = urlStr.split("/").pop() ?? "chk_test_1";
            return Response.json({
              checkout_id: checkoutId,
              status: retrievedCheckoutStatus,
              payment_status: retrievedCheckoutStatus === "completed" ? "paid" : "unpaid",
              charge_id: retrievedCheckoutStatus === "completed" ? "chr_verify_01" : null,
              amount: "85000.00",
              currency: "NGN",
            });
          }
          return Response.json({ error_code: "NOT_FOUND" }, { status: 404 });
        },
      },
    });

    // 1. Create registration -> returns hosted Bachs checkout URL
    const regRes = await bachsApp.handle(
      new Request("http://localhost/api/registrations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          programmeId: "prog_piano_beginner",
          fullName: "Ngozi Eze",
          email: "ngozi@example.com",
          phone: "+2348090001111",
          country: "Nigeria",
          timezone: "Africa/Lagos",
          previousExperience: "Complete beginner",
          preferredDays: "Monday & Wednesday",
          preferredTime: "5:00 PM WAT",
          currency: "NGN",
        }),
      }),
    );
    expect(regRes.status).toBe(200);
    const createdReg = (await regRes.json()) as {
      reference: string;
      payment: { provider: string; checkoutId: string; checkoutUrl: string };
    };
    expect(createdReg.payment.provider).toBe("bachs");
    expect(createdReg.payment.checkoutId).toBe("chk_test_1");
    expect(createdReg.payment.checkoutUrl).toBe("https://checkout.bachs.io/c/chk_test_1");

    // 2. Calling verify while Bachs session is still open returns 202 pending (NOT failed)
    const pendingRes = await bachsApp.handle(
      new Request("http://localhost/api/payments/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference: createdReg.reference }),
      }),
    );
    expect(pendingRes.status).toBe(202);

    // 3. Unsigned webhook is rejected with 401
    const badWebhook = await bachsApp.handle(
      new Request("http://localhost/api/payments/webhooks/bachs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: "evt_bad", type: "collection.succeeded" }),
      }),
    );
    expect(badWebhook.status).toBe(401);

    // 4. Signed collection.succeeded webhook confirms registration
    const webhookBody = JSON.stringify({
      id: "evt_ssmc_reg_01",
      type: "collection.succeeded",
      created_at: new Date().toISOString(),
      data: {
        charge_id: "chr_ssmc_01",
        checkout_id: "chk_test_1",
        status: "SUCCEEDED",
        amount: "85000.00",
        currency: "NGN",
        metadata: { shared_soundz_reference: createdReg.reference },
      },
    });
    const okWebhook = await bachsApp.handle(
      new Request("http://localhost/api/payments/webhooks/bachs", {
        method: "POST",
        headers: signBachsWebhook(webhookSecret, webhookBody),
        body: webhookBody,
      }),
    );
    expect(okWebhook.status).toBe(200);
    expect(await okWebhook.json()).toEqual({ status: "applied" });

    // 5. Duplicate delivery of same event is idempotently ignored
    const dupWebhook = await bachsApp.handle(
      new Request("http://localhost/api/payments/webhooks/bachs", {
        method: "POST",
        headers: signBachsWebhook(webhookSecret, webhookBody),
        body: webhookBody,
      }),
    );
    expect(dupWebhook.status).toBe(200);
    expect(await dupWebhook.json()).toEqual({ status: "duplicate" });

    // 6. Browser redirect verify returns paid + alreadyVerified + full details
    retrievedCheckoutStatus = "completed";
    const verifiedRes = await bachsApp.handle(
      new Request("http://localhost/api/payments/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reference: createdReg.reference }),
      }),
    );
    expect(verifiedRes.status).toBe(200);
    const verifiedData = (await verifiedRes.json()) as {
      ok: boolean;
      status: string;
      alreadyVerified: boolean;
      details: { email: string; programmeTitle: string };
    };
    expect(verifiedData.ok).toBe(true);
    expect(verifiedData.status).toBe("paid");
    expect(verifiedData.alreadyVerified).toBe(true);
    expect(verifiedData.details.email).toBe("ngozi@example.com");
    expect(verifiedData.details.programmeTitle).toContain("Piano");

    // 7. Signed refund.paid webhook marks payment as refunded
    const refundBody = JSON.stringify({
      id: "evt_ssmc_ref_01",
      type: "refund.paid",
      created_at: new Date().toISOString(),
      data: {
        charge_id: "chr_ssmc_01",
        refund_id: "ref_ssmc_01",
        refunded_amount: "85000.00",
        status: "paid",
      },
    });
    const refundRes = await bachsApp.handle(
      new Request("http://localhost/api/payments/webhooks/bachs", {
        method: "POST",
        headers: signBachsWebhook(webhookSecret, refundBody),
        body: refundBody,
      }),
    );
    expect(refundRes.status).toBe(200);
    expect(await refundRes.json()).toEqual({ status: "applied" });
  });
});
