import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import {
  lessonSessions,
  registrations,
  teacherNotices,
  teacherReviews,
  teachers,
  type SharedSoundzDb,
} from "@shared-soundz/db";
import type { SessionUser } from "./auth.ts";
import { sendAndLogEmail } from "./email.ts";
import { parseSlots } from "./lesson-times.ts";

type Teacher = typeof teachers.$inferSelect;

export const parseList = (raw: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
};

/** What they teach. Teachers added before profiles existed only have a sentence about it. */
export function instrumentsOf(teacher: Teacher, known: string[]): string[] {
  const chosen = parseList(teacher.instruments);
  if (chosen.length > 0) return chosen;
  const text = teacher.instrumentSpecialisation.toLowerCase();
  return known.filter((name) => text.includes(name.toLowerCase()));
}

/** Families can book them: approved, switched on and with free times. */
export const isBookable = (t: Teacher) =>
  t.reviewStatus === "approved" && t.active && parseSlots(t.availability).length > 0;

/** What is still missing before the school can look at a profile. */
export function missingFromProfile(t: Teacher): string[] {
  return [
    ...(t.photoUrl ? [] : ["photo"]),
    ...(parseList(t.instruments).length ? [] : ["instruments"]),
    ...(t.qualifications ? [] : ["qualifications"]),
    ...(t.biography.length >= 40 ? [] : ["biography"]),
    ...(t.phone ? [] : ["phone"]),
    ...(t.country ? [] : ["country"]),
    ...(parseSlots(t.availability).length ? [] : ["times"]),
  ];
}

/**
 * The profile behind a teacher's account, made on the first visit. A profile the school already
 * added under this address is only handed over once the address is confirmed.
 */
export async function profileFor(
  db: SharedSoundzDb,
  user: SessionUser,
): Promise<Teacher | "confirm-email"> {
  const [mine] = await db.select().from(teachers).where(eq(teachers.userId, user.id)).limit(1);
  if (mine) return mine;
  const [added] = await db.select().from(teachers).where(eq(teachers.email, user.email)).limit(1);
  if (added) {
    if (added.userId || !user.emailVerified) return "confirm-email";
    const [linked] = await db
      .update(teachers)
      .set({ userId: user.id })
      .where(and(eq(teachers.id, added.id), isNull(teachers.userId)))
      .returning();
    return linked ?? "confirm-email";
  }
  await db
    .insert(teachers)
    .values({
      id: `tch_${crypto.randomUUID().slice(0, 10)}`,
      userId: user.id,
      reviewStatus: "draft",
      fullName: user.name,
      email: user.email,
      phone: user.phone,
      country: user.country,
      timezone: user.timezone,
      instrumentSpecialisation: "",
      qualifications: "",
      biography: "",
      createdAt: new Date().toISOString(),
    })
    .onConflictDoNothing();
  const [made] = await db.select().from(teachers).where(eq(teachers.userId, user.id)).limit(1);
  return made ?? "confirm-email";
}

/** Average rating and number of ratings for each teacher. */
export async function ratings(db: SharedSoundzDb) {
  const rows = await db
    .select({ teacherId: teacherReviews.teacherId, rating: teacherReviews.rating })
    .from(teacherReviews);
  const sums = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    const s = sums.get(r.teacherId) ?? { total: 0, count: 0 };
    sums.set(r.teacherId, { total: s.total + r.rating, count: s.count + 1 });
  }
  return new Map(
    [...sums].map(([id, s]) => [
      id,
      { rating: Math.round((s.total / s.count) * 10) / 10, reviews: s.count },
    ]),
  );
}

export async function latestReviews(db: SharedSoundzDb) {
  const rows = await db
    .select({
      teacherId: teacherReviews.teacherId,
      rating: teacherReviews.rating,
      comment: teacherReviews.comment,
      name: registrations.fullName,
    })
    .from(teacherReviews)
    .innerJoin(registrations, eq(registrations.id, teacherReviews.registrationId))
    .orderBy(desc(teacherReviews.createdAt));
  // Families are only ever named by their first name
  return rows
    .filter((r) => r.comment)
    .map((r) => ({ ...r, name: r.name.trim().split(/\s+/)[0] ?? "" }));
}

/** Tells a teacher something, on their dashboard and by email. */
export async function tellTeacher(
  db: SharedSoundzDb,
  teacherId: string | null,
  news: { subject: string; message: string; details?: string; appUrl: string },
): Promise<void> {
  if (!teacherId) return;
  const [teacher] = await db.select().from(teachers).where(eq(teachers.id, teacherId)).limit(1);
  if (!teacher) return;
  await db.insert(teacherNotices).values({
    id: `ntc_${crypto.randomUUID().slice(0, 12)}`,
    teacherId,
    message: news.message,
    createdAt: new Date().toISOString(),
  });
  await sendAndLogEmail(db, {
    recipient: teacher.email,
    subject: news.subject,
    body: `Hello ${teacher.fullName},\n\n${news.message}\n${news.details ? `\n${news.details}\n` : ""}\nSee your dashboard at ${news.appUrl}/teach.\n\nShared Soundz Musical Consult`,
    kind: "teacher_notice",
  });
}

/** Hands the lessons still to come to another teacher. Those already taught stay with whoever taught them. */
export async function reassignLessons(
  db: SharedSoundzDb,
  registrationId: string,
  teacherId: string | null,
): Promise<void> {
  await db
    .update(lessonSessions)
    .set({ teacherId, updatedAt: new Date().toISOString() })
    .where(
      and(
        eq(lessonSessions.registrationId, registrationId),
        eq(lessonSessions.studentMarkedDone, false),
        or(
          gt(lessonSessions.scheduledStart, new Date().toISOString()),
          isNull(lessonSessions.teacherId),
        ),
      ),
    );
}
