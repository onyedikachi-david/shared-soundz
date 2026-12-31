import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { formatMoney, monthName, type Currency } from "@shared-soundz/core";
import { payouts, teachers, type SharedSoundzDb } from "@shared-soundz/db";
import { BachsApiError, majorAmountToDecimal, type BachsApi } from "./bachs.ts";
import { getAdminNotificationEmail, sendAndLogEmail } from "./email.ts";
import { tellTeacher } from "./teachers.ts";

type Payout = typeof payouts.$inferSelect;
type Json = Record<string, any>;

/** How long a withdrawal may sit before we ask Bachs what became of it. */
const RECHECK_MS = 60_000;
const DAY_MS = 86_400_000;

const REASONS: Record<string, string> = {
  INSUFFICIENT_BALANCE: "There is not enough naira in your Bachs balance.",
  PLATFORM_FEE_UNFUNDED: "There is not enough naira in your Bachs balance for the ₦50 bank fee.",
  ORGANIZATION_IN_DEBT: "Your Bachs balance is below zero.",
  AMOUNT_BELOW_MINIMUM: "Bachs cannot send less than ₦100.",
  CONNECT_NEEDS_A_BUSINESS:
    "Bachs only lets registered businesses pay other people. Upgrade your Bachs account to a business.",
  email_not_persons_own: "Bachs needs the teacher's own email address, not one of the school's.",
  FORBIDDEN: "Your Bachs key is not allowed to do this. Check its permissions.",
  UNAUTHORIZED: "Bachs did not accept your key.",
  PAYOUTS_PAUSED: "Bachs has paused payouts for this teacher.",
};
const reasonFor = (code: string | null) =>
  REASONS[code ?? ""] ?? `Bachs refused it${code ? ` (${code})` : ""}.`;

/** Naira to a bank Bachs knows. Anything else is paid by the school itself. */
export const canSend = (p: Pick<Payout, "currency" | "bankCode">) =>
  p.currency === "NGN" && p.bankCode !== "";

/**
 * Pays teachers through Bachs. Each teacher has a sub account that only receives money: a
 * withdrawal moves their pay into it, then on to their bank.
 *
 * Every step first looks for its own earlier result, so a withdrawal cut off halfway can be
 * picked up again without paying twice.
 */
export function createPayoutService(options: {
  db: SharedSoundzDb;
  appUrl: string;
  getApi: () => BachsApi | null;
}) {
  const { db, appUrl, getApi } = options;
  let banks: { at: number; live: boolean; list: Array<{ name: string; code: string }> } | null = null;

  const save = (id: string, values: Partial<typeof payouts.$inferInsert>) =>
    db
      .update(payouts)
      .set({ ...values, updatedAt: new Date().toISOString() })
      .where(eq(payouts.id, id));

  const attemptReference = (p: Payout) => `${p.reference}-${p.attempt}`;

  async function accountOf(api: BachsApi, p: Payout): Promise<string> {
    const [teacher] = await db.select().from(teachers).where(eq(teachers.id, p.teacherId)).limit(1);
    if (!teacher) throw new Error("Teacher not found");
    // Test accounts do not exist on the live side, so each remembers where it was opened
    const prefix = api.isLiveKey ? "live:" : "test:";
    if (teacher.payoutAccount.startsWith(prefix)) return teacher.payoutAccount.slice(prefix.length);
    const names = teacher.fullName.trim().split(/\s+/);
    const account: Json = await api.request("POST", "/v1/accounts", {
      idempotencyKey: `${attemptReference(p)}-account`,
      body: {
        contact_email: teacher.email,
        display_name: teacher.fullName,
        first_name: names[0],
        last_name: names.slice(1).join(" ") || names[0],
        country: "NG",
        entity_type: "individual",
        capabilities: { payouts: { requested: true } },
        // The school covers the bank fee, so teachers get exactly what their dashboard says
        responsibilities: { losses: { collector: "platform" }, fees: { collector: "platform" } },
        dashboard: "none",
      },
    });
    await db
      .update(teachers)
      .set({ payoutAccount: `${prefix}${account.id}` })
      .where(eq(teachers.id, teacher.id));
    return account.id;
  }

  async function bankOf(api: BachsApi, account: string, p: Payout): Promise<string> {
    const saved: Json = await api.request("GET", "/v1/payouts/destinations?currency=NGN&limit=100", {
      account,
    });
    const known = (saved.destinations ?? []).find(
      (d: Json) =>
        d.account_number === p.accountNumber && d.bank_code === p.bankCode && d.is_usable !== false,
    );
    if (known) return known.id;
    const added: Json = await api.request("POST", "/v1/payouts/destinations", {
      account,
      idempotencyKey: `${attemptReference(p)}-bank`,
      body: {
        currency: "NGN",
        type: "bank_account",
        account_number: p.accountNumber,
        bank_code: p.bankCode,
      },
    });
    return added.id;
  }

  async function moveToTeacher(api: BachsApi, account: string, p: Payout): Promise<void> {
    if (p.transferId) return;
    const made: Json = await api.request(
      "GET",
      `/v1/transfers?connected_account_id=${encodeURIComponent(account)}&kind=manual&limit=100`,
    );
    const transfer: Json =
      (made.items ?? []).find(
        (x: Json) => x.transfer_group === p.reference && x.destination === account,
      ) ??
      (await api.request("POST", "/v1/transfers", {
        idempotencyKey: `${p.reference}-transfer`,
        body: {
          destination: account,
          amount: majorAmountToDecimal(p.amount),
          currency: "NGN",
          transfer_group: p.reference,
          description: `Lessons in ${monthName(p.month)}`,
        },
      }));
    await save(p.id, { transferId: transfer.id });
  }

  const findPayout = async (api: BachsApi, account: string, reference: string) => {
    const found: Json = await api.request(
      "GET",
      `/v1/payouts?reference=${encodeURIComponent(reference)}`,
      { account },
    );
    return (found.items ?? [])[0] as Json | undefined;
  };

  /** Ends a withdrawal that is being sent, once, and tells the teacher. */
  async function settle(p: Payout, status: "paid" | "failed", note = ""): Promise<boolean> {
    const done = await db
      .update(payouts)
      .set({ status, note, updatedAt: new Date().toISOString() })
      .where(
        and(eq(payouts.id, p.id), eq(payouts.status, "processing"), eq(payouts.attempt, p.attempt)),
      )
      .returning({ id: payouts.id });
    if (done.length > 0) await tellResult({ ...p, status, note });
    return done.length > 0;
  }

  async function tellResult(p: Payout): Promise<void> {
    const amount = formatMoney(p.amount, p.currency as Currency);
    await tellTeacher(
      db,
      p.teacherId,
      p.status === "paid"
        ? {
            appUrl,
            subject: `You have been paid ${amount}`,
            message: `We sent ${amount} for ${monthName(p.month)} to your ${p.bankName} account.`,
          }
        : {
            appUrl,
            subject: "Your withdrawal did not go through",
            message: `We could not send ${amount} for ${monthName(p.month)}.${p.note ? ` ${p.note}` : ""} Check your bank details and withdraw again.`,
          },
    );
  }

  /** Takes a withdrawal as far as it goes now. Safe to call again at any point. */
  async function proceed(p: Payout): Promise<void> {
    try {
      const api = getApi();
      if (!api) throw new BachsApiError(null, false, "UNAUTHORIZED");
      const account = await accountOf(api, p);
      const reference = attemptReference(p);
      let sent = await findPayout(api, account, reference);
      if (!sent) {
        const destination = await bankOf(api, account, p);
        await moveToTeacher(api, account, p);
        sent = (await api.request("POST", "/v1/payouts", {
          account,
          idempotencyKey: reference,
          body: {
            destination,
            amount: majorAmountToDecimal(p.amount),
            reference,
            narration: "Shared Soundz",
          },
        })) as Json;
      }
      if (sent.status === "completed") await settle(p, "paid");
      else if (sent.status === "failed") await settle(p, "failed", sent.failure_reason ?? "");
      else await save(p.id, { providerId: sent.id });
    } catch (error) {
      // No clear answer: it stays "processing", and the next check picks it up
      if (!(error instanceof BachsApiError) || error.retryable) {
        console.error(`[payouts] ${p.reference} is unfinished`, error);
        return;
      }
      const note = reasonFor(error.providerCode);
      const back = await db
        .update(payouts)
        .set({ status: "requested", note, updatedAt: new Date().toISOString() })
        .where(
          and(eq(payouts.id, p.id), eq(payouts.status, "processing"), eq(payouts.attempt, p.attempt)),
        )
        .returning({ id: payouts.id });
      if (back.length > 0) await askSchool({ ...p, note });
    }
  }

  /** Tells the school that a withdrawal needs them. */
  async function askSchool(p: Payout): Promise<void> {
    const amount = formatMoney(p.amount, p.currency as Currency);
    await sendAndLogEmail(db, {
      recipient: getAdminNotificationEmail(),
      subject: `Withdrawal to pay: ${p.accountName}, ${amount}`,
      body: `${p.accountName} asks to withdraw ${amount} for ${monthName(p.month)} (${p.lessons} lessons, all marked as done).\n\n${p.note ? `It was not sent automatically. ${p.note}\n\n` : ""}Reference: ${p.reference}\n\nPay it at ${appUrl}/admin under Money.`,
      kind: "admin_withdrawal",
    });
  }

  return {
    isAutomatic: () => getApi() !== null,

    /** The banks a teacher can pick from. Empty when Bachs is not set up. */
    async banks(): Promise<Array<{ name: string; code: string }>> {
      const api = getApi();
      if (!api) return [];
      if (banks && banks.live === api.isLiveKey && Date.now() - banks.at < DAY_MS) return banks.list;
      const res: Json = await api.request("GET", "/v1/reference/banks?country=NG");
      const list = ((res.banks ?? []) as Json[])
        .map((b) => ({ name: String(b.name), code: String(b.code) }))
        .sort((a, b) => a.name.localeCompare(b.name));
      banks = { at: Date.now(), live: api.isLiveKey, list };
      return list;
    },

    /** The name the bank has for an account number, or null when there is no such account. */
    async holderName(bankCode: string, accountNumber: string): Promise<string | null> {
      const api = getApi();
      if (!api) return null;
      const res: Json = await api.request("POST", "/v1/misc/bank-accounts/resolve", {
        body: { account_number: accountNumber, bank_code: bankCode, country: "NG" },
      });
      return res.resolved === true && res.account_name ? String(res.account_name) : null;
    },

    /** Sends a withdrawal that is waiting, or leaves it with the school when Bachs cannot. */
    async start(id: string): Promise<Payout | null> {
      const [waiting] = await db.select().from(payouts).where(eq(payouts.id, id)).limit(1);
      if (!waiting || waiting.status !== "requested") return null;
      if (!getApi() || !canSend(waiting)) {
        await askSchool(waiting);
        return waiting;
      }
      // Only one caller gets to send it
      const [mine] = await db
        .update(payouts)
        .set({
          status: "processing",
          note: "",
          providerId: "",
          attempt: sql`${payouts.attempt} + 1`,
          updatedAt: new Date().toISOString(),
        })
        .where(and(eq(payouts.id, id), eq(payouts.status, "requested")))
        .returning();
      if (!mine) return null;
      await proceed(mine);
      const [after] = await db.select().from(payouts).where(eq(payouts.id, id)).limit(1);
      return after ?? null;
    },

    /** Asks Bachs about withdrawals still on their way, in case one of its messages was missed. */
    async refresh(teacherId?: string): Promise<void> {
      const before = new Date(Date.now() - RECHECK_MS).toISOString();
      const old = and(eq(payouts.status, "processing"), lt(payouts.updatedAt, before));
      const stale = await db
        .select({ id: payouts.id })
        .from(payouts)
        .where(teacherId ? and(old, eq(payouts.teacherId, teacherId)) : old)
        .limit(5);
      if (stale.length === 0) return;
      const mine = await db
        .update(payouts)
        .set({ updatedAt: new Date().toISOString() })
        .where(and(old, inArray(payouts.id, stale.map((p) => p.id))))
        .returning();
      await Promise.all(mine.map(proceed));
    },

    /** Handles payout.paid and payout.failed. Returns null for any other message. */
    async handleEvent(payload: unknown): Promise<{ eventId: string; reference: string } | null> {
      const event = payload as Json | null;
      const type = event?.type;
      if (type !== "payout.paid" && type !== "payout.failed") return null;
      const eventId = String(event?.id ?? "");
      const reference = String(event?.data?.reference ?? "");
      const match = /^(.+)-(\d+)$/.exec(reference);
      if (!eventId.startsWith("evt_") || !match) return { eventId, reference };
      const [p] = await db.select().from(payouts).where(eq(payouts.reference, match[1]!)).limit(1);
      // A late message about an earlier try says nothing about this one
      if (p && attemptReference(p) === reference) {
        await settle(
          p,
          type === "payout.paid" ? "paid" : "failed",
          type === "payout.failed" ? String(event?.data?.error ?? "") : "",
        );
      }
      return { eventId, reference };
    },

    /** The school paid a withdrawal itself, or says that it cannot be paid. */
    async settleByHand(id: string, status: "paid" | "failed", note: string): Promise<string | null> {
      const [p] = await db
        .update(payouts)
        .set({ status, note, updatedAt: new Date().toISOString() })
        .where(and(eq(payouts.id, id), eq(payouts.status, "requested")))
        .returning();
      if (!p) return "This withdrawal has already been dealt with.";
      if (status === "paid" && p.transferId) {
        // An earlier try left the money in the teacher's Bachs account. It is the school's again.
        try {
          const api = getApi();
          if (!api) throw new Error("Bachs is not set up");
          await api.request("POST", "/v1/transfers", {
            account: await accountOf(api, p),
            idempotencyKey: `${p.reference}-back`,
            body: {
              destination: "self",
              amount: majorAmountToDecimal(p.amount),
              currency: "NGN",
              transfer_group: p.reference,
              description: "Paid another way",
            },
          });
          await save(p.id, { transferId: "" });
        } catch (error) {
          console.error(`[payouts] ${p.reference} could not be taken back`, error);
          await save(p.id, { status: "requested", note: p.note });
          return "Bachs still holds this money for the teacher and did not give it back. Try again in a moment.";
        }
      }
      await tellResult(p);
      return null;
    },
  };
}

export type PayoutService = ReturnType<typeof createPayoutService>;
