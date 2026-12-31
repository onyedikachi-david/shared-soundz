import { afterEach, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { emailLogs, payouts, teacherNotices, teachers } from "@shared-soundz/db";
import { createDatabase } from "@shared-soundz/db/client";
import { createPaymentService } from "./services/payments.ts";
import { createPayoutService } from "./services/payouts.ts";

/** A small Bachs that keeps balances, so a double payment shows up as missing money. */
function fakeBachs(balance = 100_000) {
  const state = {
    school: balance,
    teacher: 0,
    bank: 0,
    accounts: 0,
    accountKey: "",
    bankStatus: "processing",
    transfers: [] as any[],
    payouts: [] as any[],
    destinations: [] as any[],
    /** Runs after a request has done its work: a way to lose the answer. */
    loseAnswerTo: "",
    refuse: {} as Record<string, string>,
    calls: [] as string[],
  };
  const fetch = async (url: any, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(String(url));
    const key = `${init?.method} ${pathname}`;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const acting = new Headers(init?.headers).get("x-account-id");
    state.calls.push(key);
    const refusal = state.refuse[key];
    if (refusal) return Response.json({ error_code: refusal }, { status: 400 });
    const answer = ((): any => {
      switch (key) {
        case "POST /v1/accounts": {
          // Bachs replays its first answer to a repeated key
          const repeat = new Headers(init?.headers).get("idempotency-key")!;
          if (repeat !== state.accountKey) state.accounts += 1;
          state.accountKey = repeat;
          expect(body.responsibilities.fees.collector).toBe("platform");
          return { id: `acct_${state.accounts}` };
        }
        case "GET /v1/payouts/destinations":
          return { destinations: state.destinations };
        case "POST /v1/payouts/destinations": {
          const d = { id: `pd_${state.destinations.length}`, is_usable: true, ...body };
          state.destinations.push(d);
          return d;
        }
        case "GET /v1/transfers":
          return { items: state.transfers };
        case "POST /v1/transfers": {
          const amount = Number(body.amount);
          if (body.destination === "self") {
            expect(acting).toBe("acct_1");
            state.teacher -= amount;
            state.school += amount;
          } else {
            if (state.school < amount) return "INSUFFICIENT_BALANCE";
            state.school -= amount;
            state.teacher += amount;
          }
          const made = { id: `tr_${state.transfers.length}`, ...body };
          state.transfers.push(made);
          return made;
        }
        case "GET /v1/payouts":
          return { items: state.payouts.filter((p) => p.reference === searchParams.get("reference")) };
        case "POST /v1/payouts": {
          expect(acting).toBe("acct_1");
          if (state.teacher < Number(body.amount)) return "INSUFFICIENT_BALANCE";
          state.teacher -= Number(body.amount);
          state.bank += Number(body.amount);
          const p = { id: `pay_${state.payouts.length}`, status: state.bankStatus, ...body };
          state.payouts.push(p);
          return p;
        }
        default:
          return "NOT_FOUND";
      }
    })();
    if (state.loseAnswerTo === key) {
      state.loseAnswerTo = "";
      throw new Error("connection lost");
    }
    return typeof answer === "string"
      ? Response.json({ error_code: answer }, { status: 400 })
      : Response.json(answer);
  };
  return { state, fetch };
}

async function setup(balance?: number, bankCode = "058") {
  const { db } = createDatabase(":memory:");
  const bachs = fakeBachs(balance);
  const { getApi } = createPaymentService({ apiKey: "sk_live_x", webhookSecret: "", fetch: bachs.fetch });
  const service = createPayoutService({ db, appUrl: "https://school.test", getApi });
  const now = new Date().toISOString();
  await db.insert(teachers).values({
    id: "t1", fullName: "Ngozi Eze", email: "ngozi@example.com", phone: "1", country: "Nigeria",
    instrumentSpecialisation: "Piano", qualifications: "", biography: "", createdAt: now,
  });
  await db.insert(payouts).values({
    id: "p1", reference: "SSMC-PAY-A-B", teacherId: "t1", month: "2026-11", currency: "NGN", lessons: 5,
    gross: 20_000, fee: 4_000, amount: 16_000, bankName: "GTBank", bankCode, accountNumber: "0123456789",
    accountName: "NGOZI EZE", createdAt: now, updatedAt: now,
  });
  const row = async () => (await db.select().from(payouts).where(eq(payouts.id, "p1")))[0]!;
  const event = (type: string, reference: string, data = {}) =>
    service.handleEvent({ id: "evt_1", type, data: { reference, ...data } });
  // As if a minute had passed
  const later = async () => {
    await db.update(payouts).set({ updatedAt: "2020-01-01T00:00:00.000Z" });
    await service.refresh();
  };
  const again = async () => {
    await db.update(payouts).set({ status: "requested" });
    return service.start("p1");
  };
  return { db, service, state: bachs.state, row, event, later, again };
}

const quiet = console.error;
afterEach(() => {
  console.error = quiet;
});

describe("paying teachers through Bachs", () => {
  test("sends exactly what was earned, once", async () => {
    const { db, service, state, row, event } = await setup();
    await Promise.all([service.start("p1"), service.start("p1")]);
    expect(state).toMatchObject({ school: 84_000, teacher: 0, bank: 16_000, accounts: 1 });
    expect((await row()).status).toBe("processing");
    await event("payout.failed", "SSMC-PAY-A-B-9", { error: "old" });
    expect((await row()).status).toBe("processing");
    await event("payout.paid", "SSMC-PAY-A-B-1");
    expect((await row()).status).toBe("paid");
    // A message that arrives twice, or late, changes nothing
    await event("payout.failed", "SSMC-PAY-A-B-1", { error: "late" });
    expect((await row()).status).toBe("paid");
    expect(await service.handleEvent({ type: "refund.paid" })).toBeNull();
    const news = await db.select().from(teacherNotices);
    expect(news.map((n) => n.message)).toEqual([expect.stringContaining("for November 2026 to your")]);
  });

  for (const step of [
    "POST /v1/accounts",
    "POST /v1/payouts/destinations",
    "POST /v1/transfers",
    "POST /v1/payouts",
  ]) {
    test(`does not pay twice when the answer to ${step} is lost`, async () => {
      console.error = () => {};
      const { state, service, row, later } = await setup();
      state.loseAnswerTo = step;
      await service.start("p1");
      expect((await row()).status).toBe("processing");
      expect(await service.settleByHand("p1", "paid", "")).toContain("already");
      await later();
      expect(state).toMatchObject({ school: 84_000, teacher: 0, bank: 16_000 });
      state.payouts[0].status = "completed";
      await later();
      expect((await row()).status).toBe("paid");
      expect(state.payouts).toHaveLength(1);
    });
  }

  test("leaves it with the school when the balance is too low, then sends it", async () => {
    const { db, state, service, row } = await setup(500);
    expect((await service.start("p1"))!.status).toBe("requested");
    expect((await row()).note).toContain("not enough naira");
    const [email] = await db.select().from(emailLogs).where(eq(emailLogs.kind, "admin_withdrawal"));
    expect(email!.body).toContain("for November 2026 (");
    expect(state.payouts).toHaveLength(0);
    state.school = 50_000;
    expect((await service.start("p1"))!.status).toBe("processing");
    expect(state).toMatchObject({ school: 34_000, bank: 16_000 });
  });

  test("a payout the bank turns down is sent again without a second transfer", async () => {
    const { state, row, service, event, again } = await setup();
    await service.start("p1");
    state.teacher += 16_000;
    state.bank -= 16_000;
    await event("payout.failed", "SSMC-PAY-A-B-1", { error: "The account number is wrong." });
    expect(await row()).toMatchObject({ status: "failed", note: "The account number is wrong." });
    await again();
    expect(state).toMatchObject({ school: 84_000, teacher: 0, bank: 16_000 });
    expect(state.payouts.map((p) => p.reference)).toEqual(["SSMC-PAY-A-B-1", "SSMC-PAY-A-B-2"]);
  });

  test("paying by hand takes back money left with Bachs", async () => {
    const { state, service, row } = await setup();
    state.refuse["POST /v1/payouts"] = "PLATFORM_FEE_UNFUNDED";
    await service.start("p1");
    expect(state).toMatchObject({ school: 84_000, teacher: 16_000 });
    expect(await service.settleByHand("p1", "paid", "")).toBeNull();
    expect(state).toMatchObject({ school: 100_000, teacher: 0, bank: 0 });
    expect((await row()).status).toBe("paid");
  });

  test("leaves banks outside Nigeria to the school", async () => {
    const { state, service } = await setup(100_000, "");
    expect((await service.start("p1"))!.status).toBe("requested");
    expect(state.calls).toHaveLength(0);
  });
});
