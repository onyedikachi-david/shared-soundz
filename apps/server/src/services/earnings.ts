import { and, eq, isNull, notInArray } from "drizzle-orm";
import { platformPercentFrom } from "@shared-soundz/core";
import {
  lessonSessions,
  payouts,
  registrations,
  siteSettings,
  type SharedSoundzDb,
} from "@shared-soundz/db";

export const PLATFORM_PERCENT_KEY = "platformPercent";

type Payout = typeof payouts.$inferSelect;

export interface Statement {
  teacherId: string;
  month: string; // 2027-01, in Lagos
  currency: string;
  lessons: number;
  taught: number;
  /** Lessons that are over but not ticked yet. */
  unticked: number;
  gross: number;
  fee: number;
  net: number;
  /** The part of `net` for lessons already ticked. */
  earned: number;
  status: "open" | "unticked" | "ready" | "requested" | "processing" | "paid" | "failed";
  payout: Payout | null;
}

// Lagos is an hour ahead of UTC all year
const LAGOS_MS = 3_600_000;
export const monthOf = (iso: string) =>
  new Date(Date.parse(iso) + LAGOS_MS).toISOString().slice(0, 7);

export async function platformPercent(db: SharedSoundzDb): Promise<number> {
  const [row] = await db
    .select()
    .from(siteSettings)
    .where(eq(siteSettings.key, PLATFORM_PERCENT_KEY))
    .limit(1);
  return platformPercentFrom(row?.value);
}

/** One lesson's part of a sum. The parts always add up to the whole sum. */
const part = (sum: number, index: number, count: number) =>
  Math.floor((sum * index) / count) - Math.floor((sum * (index - 1)) / count);

/**
 * What teachers earn, month by month. A month can be withdrawn once it is over and every
 * lesson in it has been ticked by the student.
 */
export async function teacherStatements(
  db: SharedSoundzDb,
  teacherId?: string,
  now = new Date().toISOString(),
): Promise<Statement[]> {
  const [rows, made, percentNow] = await Promise.all([
    db
      .select({
        teacherId: lessonSessions.teacherId,
        registrationId: lessonSessions.registrationId,
        number: lessonSessions.sessionNumber,
        start: lessonSessions.scheduledStart,
        end: lessonSessions.scheduledEnd,
        done: lessonSessions.studentMarkedDone,
        amount: registrations.amount,
        currency: registrations.currency,
        percent: registrations.platformPercent,
        enrolment: registrations.enrolmentStatus,
      })
      .from(lessonSessions)
      .innerJoin(registrations, eq(registrations.id, lessonSessions.registrationId))
      .where(eq(registrations.paymentStatus, "paid")),
    teacherId
      ? db.select().from(payouts).where(eq(payouts.teacherId, teacherId))
      : db.select().from(payouts),
    platformPercent(db),
  ]);

  const termLength = new Map<string, number>();
  for (const r of rows) {
    termLength.set(r.registrationId, (termLength.get(r.registrationId) ?? 0) + 1);
  }
  const byKey = new Map<string, Statement>();
  const keyOf = (t: string, month: string, currency: string) => `${t}|${month}|${currency}`;
  const thisMonth = monthOf(now);

  for (const r of rows) {
    if (!r.teacherId || (teacherId && r.teacherId !== teacherId)) continue;
    // Lessons never given before a cancellation are owed to nobody
    if (r.enrolment === "cancelled" && !r.done) continue;
    const month = monthOf(r.start);
    const key = keyOf(r.teacherId, month, r.currency);
    let s = byKey.get(key);
    if (!s) {
      s = {
        teacherId: r.teacherId,
        month,
        currency: r.currency,
        lessons: 0,
        taught: 0,
        unticked: 0,
        gross: 0,
        fee: 0,
        net: 0,
        earned: 0,
        status: "open",
        payout: null,
      };
      byKey.set(key, s);
    }
    const count = termLength.get(r.registrationId)!;
    const fee = Math.ceil((r.amount * (r.percent ?? percentNow)) / 100);
    const gross = part(r.amount, r.number, count);
    const net = part(r.amount - fee, r.number, count);
    s.lessons += 1;
    s.gross += gross;
    s.net += net;
    s.fee += gross - net;
    if (r.done) {
      s.taught += 1;
      s.earned += net;
    } else if (r.end <= now) {
      s.unticked += 1;
    }
  }

  for (const p of made) {
    const key = keyOf(p.teacherId, p.month, p.currency);
    const s = byKey.get(key);
    // What was withdrawn stays as it was, whatever happens to the lessons later
    byKey.set(key, {
      teacherId: p.teacherId,
      month: p.month,
      currency: p.currency,
      lessons: p.lessons,
      taught: p.lessons,
      unticked: s?.unticked ?? 0,
      gross: p.gross,
      fee: p.fee,
      net: p.amount,
      earned: p.amount,
      status: p.status as Statement["status"],
      payout: p,
    });
  }

  for (const s of byKey.values()) {
    if (s.payout) continue;
    if (s.month >= thisMonth) s.status = "open";
    else s.status = s.taught < s.lessons ? "unticked" : "ready";
  }
  return [...byKey.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/**
 * What teachers will still be paid from courses already sold, by currency: months to come, and
 * courses still waiting for a teacher, included.
 */
export async function owedToTeachers(
  db: SharedSoundzDb,
  statements: Statement[],
): Promise<Record<string, number>> {
  const [unbooked, percentNow] = await Promise.all([
    db
      .select({ reg: registrations })
      .from(registrations)
      .leftJoin(lessonSessions, eq(lessonSessions.registrationId, registrations.id))
      .where(
        and(
          eq(registrations.paymentStatus, "paid"),
          notInArray(registrations.enrolmentStatus, ["cancelled", "completed"]),
          isNull(lessonSessions.id),
        ),
      ),
    platformPercent(db),
  ]);
  const owed: Record<string, number> = {};
  const add = (currency: string, amount: number) => {
    owed[currency] = (owed[currency] ?? 0) + amount;
  };
  for (const s of statements) {
    if (s.status !== "paid" && s.status !== "processing") add(s.currency, s.net);
  }
  for (const { reg } of unbooked) {
    add(reg.currency, reg.amount - Math.ceil((reg.amount * (reg.platformPercent ?? percentNow)) / 100));
  }
  return owed;
}

/** Whether the money for a lesson has already been asked for, which fixes its tick in place. */
export async function isWithdrawn(
  db: SharedSoundzDb,
  lesson: { teacherId: string | null; scheduledStart: string },
): Promise<boolean> {
  if (!lesson.teacherId) return false;
  const rows = await db
    .select({ month: payouts.month })
    .from(payouts)
    .where(eq(payouts.teacherId, lesson.teacherId));
  return rows.some((p) => p.month === monthOf(lesson.scheduledStart));
}
