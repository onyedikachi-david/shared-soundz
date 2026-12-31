import { and, asc, desc, eq, gt, isNull, ne, or } from "drizzle-orm";
import { Elysia, t } from "elysia";
import { formatMoney, generatePaymentReference, type Currency } from "@shared-soundz/core";
import {
  lessonSessions,
  payouts,
  programmes,
  registrations,
  teacherNotices,
  teachers,
  type SharedSoundzDb,
} from "@shared-soundz/db";
import { SESSION_COOKIE_NAME, type SessionUser } from "./services/auth.ts";
import { platformPercent, teacherStatements } from "./services/earnings.ts";
import { getAdminNotificationEmail, sendAndLogEmail } from "./services/email.ts";
import { formatLessonTime } from "./services/lesson-moves.ts";
import { cleanSlots, parseSlots } from "./services/lesson-times.ts";
import { isValidTimeZone } from "./services/meet.ts";
import {
  instrumentsOf,
  missingFromProfile,
  parseList,
  profileFor,
  ratings,
} from "./services/teachers.ts";
import { saveUploadedFile, type FileStore } from "./services/uploads.ts";

const httpsOrEmpty = (raw: string) =>
  raw === "" || (URL.canParse(raw) && new URL(raw).protocol === "https:");

const DAY_MS = 86_400_000;

/** A teacher's own dashboard. Every route works on the signed-in teacher's records only. */
export function teacherRoutes({
  db,
  files,
  appUrl,
  resolveUser,
}: {
  db: SharedSoundzDb;
  files: FileStore;
  appUrl: string;
  resolveUser: (cookie: unknown) => Promise<SessionUser | null>;
}) {
  const update = (id: string, values: Partial<typeof teachers.$inferInsert>) =>
    db.update(teachers).set(values).where(eq(teachers.id, id));

  return new Elysia({ name: "teacher-routes", prefix: "/api/teacher" })
    .derive(async ({ cookie }) => {
      const user = await resolveUser(cookie[SESSION_COOKIE_NAME]?.value);
      const found = user?.role === "teacher" ? await profileFor(db, user) : null;
      return {
        teacher: found === "confirm-email" ? null : found,
        mustConfirm: found === "confirm-email",
      };
    })
    .onBeforeHandle(({ teacher, mustConfirm, status }) => {
      if (mustConfirm) {
        return status(409, {
          error: "Confirm your email address first, so we can open the profile the school made for you.",
          code: "confirm-email",
        });
      }
      if (!teacher) return status(403, { error: "Please sign in with a teacher account." });
    })

    .get("/me", async ({ teacher: signedIn }) => {
      const teacher = signedIn!;
      const [lessons, notices, statements, percent, rated, progs] = await Promise.all([
        db
          .select({
            id: lessonSessions.id,
            registrationId: lessonSessions.registrationId,
            number: lessonSessions.sessionNumber,
            topic: lessonSessions.topic,
            start: lessonSessions.scheduledStart,
            end: lessonSessions.scheduledEnd,
            meetUrl: lessonSessions.meetUrl,
            done: lessonSessions.studentMarkedDone,
            remindedAt: lessonSessions.remindedAt,
            student: registrations.fullName,
            instrument: registrations.instrument,
            tier: registrations.tier,
            experience: registrations.previousExperience,
            notes: registrations.additionalInfo,
          })
          .from(lessonSessions)
          .innerJoin(registrations, eq(registrations.id, lessonSessions.registrationId))
          .where(
            and(
              eq(lessonSessions.teacherId, teacher.id),
              or(ne(registrations.enrolmentStatus, "cancelled"), eq(lessonSessions.studentMarkedDone, true)),
            ),
          )
          .orderBy(asc(lessonSessions.scheduledStart)),
        db
          .select()
          .from(teacherNotices)
          .where(eq(teacherNotices.teacherId, teacher.id))
          .orderBy(desc(teacherNotices.createdAt))
          .limit(20),
        teacherStatements(db, teacher.id),
        platformPercent(db),
        ratings(db),
        db.select({ instrument: programmes.instrument }).from(programmes).where(eq(programmes.active, true)),
      ]);
      const taught = [...new Set(progs.map((p) => p.instrument.toLowerCase()))];
      return {
        profile: {
          ...teacher,
          instruments: instrumentsOf(teacher, taught),
          availability: parseSlots(teacher.availability),
        },
        missing: missingFromProfile(teacher),
        courseInstruments: taught,
        rating: rated.get(teacher.id) ?? null,
        platformPercent: percent,
        lessons,
        notices,
        statements,
      };
    })

    .put(
      "/profile",
      {
        body: t.Object({
          fullName: t.String({ minLength: 2, maxLength: 120 }),
          phone: t.String({ minLength: 6, maxLength: 40 }),
          country: t.String({ minLength: 2, maxLength: 80 }),
          instruments: t.Array(t.String({ minLength: 2, maxLength: 40 }), { minItems: 1, maxItems: 12 }),
          qualifications: t.String({ minLength: 2, maxLength: 200 }),
          biography: t.String({ minLength: 40, maxLength: 1200 }),
          portfolioUrl: t.String({ maxLength: 400 }),
          meetingUrl: t.String({ maxLength: 400 }),
        }),
      },
      async ({ teacher, body, status }) => {
        const portfolioUrl = body.portfolioUrl.trim();
        const meetingUrl = body.meetingUrl.trim();
        if (!httpsOrEmpty(portfolioUrl) || !httpsOrEmpty(meetingUrl)) {
          return status(400, { error: "Links must start with https://" });
        }
        const courses = await db.select({ instrument: programmes.instrument }).from(programmes);
        const known = new Set(courses.map((c) => c.instrument.toLowerCase()));
        const instruments = [...new Set(body.instruments.map((i) => i.trim().toLowerCase()))].filter(
          (i) => known.has(i),
        );
        if (instruments.length === 0) return status(400, { error: "Choose what you teach." });
        await update(teacher!.id, {
          fullName: body.fullName.trim(),
          phone: body.phone.trim(),
          country: body.country.trim(),
          instruments: JSON.stringify(instruments),
          instrumentSpecialisation: instruments
            .map((i) => i.charAt(0).toUpperCase() + i.slice(1))
            .join(", "),
          qualifications: body.qualifications.trim(),
          biography: body.biography.trim(),
          portfolioUrl,
          meetingUrl,
        });
        if (meetingUrl !== teacher!.meetingUrl) {
          const now = new Date().toISOString();
          await db
            .update(lessonSessions)
            .set({ meetUrl: meetingUrl, meetProviderMode: meetingUrl ? "manual" : "unassigned", updatedAt: now })
            .where(
              and(
                eq(lessonSessions.teacherId, teacher!.id),
                gt(lessonSessions.scheduledEnd, now),
                // A link the school set for one student stays
                or(eq(lessonSessions.meetUrl, teacher!.meetingUrl), eq(lessonSessions.meetUrl, "")),
              ),
            );
        }
        return { ok: true };
      },
    )

    .post("/photo", { body: t.Object({ image: t.File() }) }, async ({ teacher, body, status }) => {
      try {
        const saved = await saveUploadedFile(files, body.image, "photo");
        await update(teacher!.id, { photoUrl: saved.relativeUrl });
        return { url: saved.relativeUrl };
      } catch (err) {
        return status(400, { error: err instanceof Error ? err.message : "The photo was not saved." });
      }
    })

    .put(
      "/availability",
      {
        body: t.Object({
          timezone: t.String({ minLength: 2, maxLength: 80 }),
          slots: t.Array(t.String({ maxLength: 5 }), { maxItems: 200 }),
        }),
      },
      async ({ teacher, body, status }) => {
        if (!isValidTimeZone(body.timezone)) return status(400, { error: "Choose a valid time zone." });
        await update(teacher!.id, {
          timezone: body.timezone,
          availability: JSON.stringify(cleanSlots(body.slots)),
        });
        return { ok: true };
      },
    )

    .put(
      "/bank",
      {
        body: t.Object({
          bankName: t.String({ minLength: 2, maxLength: 100 }),
          bankCode: t.Optional(t.String({ maxLength: 20 })),
          accountNumber: t.String({ minLength: 6, maxLength: 40 }),
          accountName: t.String({ minLength: 2, maxLength: 120 }),
        }),
      },
      async ({ teacher, body }) => {
        await update(teacher!.id, {
          bankName: body.bankName.trim(),
          bankCode: (body.bankCode ?? "").trim(),
          accountNumber: body.accountNumber.replace(/\s+/g, ""),
          accountName: body.accountName.trim(),
        });
        // Someone else changing where the money goes should not go unnoticed
        await sendAndLogEmail(db, {
          recipient: teacher!.email,
          subject: "Your bank details were changed — Shared Soundz",
          body: `Hello ${teacher!.fullName},\n\nThe bank account for your withdrawals was just changed on your dashboard. If this was not you, change your password and contact us straight away.\n\nShared Soundz Musical Consult`,
          kind: "teacher_bank_changed",
        });
        return { ok: true };
      },
    )

    .post("/submit", async ({ teacher, status }) => {
      const missing = missingFromProfile(teacher!);
      if (missing.length > 0) {
        return status(400, { error: `Still to add: ${missing.join(", ")}.` });
      }
      const sent = await db
        .update(teachers)
        .set({ reviewStatus: "submitted" })
        .where(and(eq(teachers.id, teacher!.id), eq(teachers.reviewStatus, "draft")))
        .returning({ id: teachers.id });
      if (sent.length > 0) {
        await sendAndLogEmail(db, {
          recipient: getAdminNotificationEmail(),
          subject: `New teacher to approve: ${teacher!.fullName}`,
          body: `${teacher!.fullName} (${teacher!.email}, ${teacher!.country}) has finished a teacher profile.\n\nTeaches: ${parseList(teacher!.instruments).join(", ")}\n\nApprove it at ${appUrl}/admin under Teachers.`,
          kind: "admin_new_teacher",
        });
      }
      return { ok: true };
    })

    .post("/notices/read", async ({ teacher }) => {
      await db
        .update(teacherNotices)
        .set({ readAt: new Date().toISOString() })
        .where(and(eq(teacherNotices.teacherId, teacher!.id), isNull(teacherNotices.readAt)));
      return { ok: true };
    })

    // Asks the student to tick a lesson that has been taught
    .post("/lessons/:id/remind", async ({ teacher, params, status }) => {
      const [row] = await db
        .select({ lesson: lessonSessions, reg: registrations })
        .from(lessonSessions)
        .innerJoin(registrations, eq(registrations.id, lessonSessions.registrationId))
        .where(and(eq(lessonSessions.id, params.id), eq(lessonSessions.teacherId, teacher!.id)))
        .limit(1);
      if (!row) return status(404, { error: "Lesson not found." });
      const { lesson, reg } = row;
      const now = new Date();
      if (lesson.studentMarkedDone) return status(409, { error: "This lesson is already ticked." });
      if (lesson.scheduledEnd > now.toISOString()) {
        return status(409, { error: "This lesson is not over yet." });
      }
      if (lesson.remindedAt && Date.parse(lesson.remindedAt) > now.getTime() - DAY_MS) {
        return status(429, { error: "You already sent a reminder today." });
      }
      await db
        .update(lessonSessions)
        .set({ remindedAt: now.toISOString() })
        .where(eq(lessonSessions.id, lesson.id));
      const email = await sendAndLogEmail(db, {
        recipient: reg.email,
        subject: `Did lesson ${lesson.sessionNumber} happen? (${reg.reference})`,
        body: `Hello ${reg.fullName},\n\n${teacher!.fullName} says lesson ${lesson.sessionNumber} took place on ${formatLessonTime(lesson.scheduledStart, reg.timezone)}.\n\nIf it did, please mark it as done at ${appUrl}/account. Teachers are only paid for lessons their students have marked.\n\nIf it did not happen, reply to this email and tell us.\n\nShared Soundz Musical Consult`,
        kind: "lesson_tick_reminder",
      });
      return { ok: true, emailed: email.status === "sent" };
    })

    .post(
      "/withdraw",
      { body: t.Object({ month: t.String({ maxLength: 7 }), currency: t.String({ maxLength: 3 }) }) },
      async ({ teacher: signedIn, body, status }) => {
        const teacher = signedIn!;
        if (!teacher.accountNumber || !teacher.bankName || !teacher.accountName) {
          return status(400, { error: "Add your bank details first." });
        }
        const statement = (await teacherStatements(db, teacher.id)).find(
          (s) => s.month === body.month && s.currency === body.currency,
        );
        if (!statement) return status(404, { error: "You have no lessons in that month." });
        if (statement.status === "open") {
          return status(409, { error: "You can withdraw this once the month is over." });
        }
        if (statement.status === "unticked") {
          const left = statement.lessons - statement.taught;
          return status(409, {
            error: `${left} ${left === 1 ? "lesson" : "lessons"} in this month ${left === 1 ? "is" : "are"} not marked as done yet.`,
          });
        }
        if (statement.status !== "ready" && statement.status !== "failed") {
          return status(409, { error: "You have already withdrawn this month." });
        }
        if (statement.net <= 0) return status(409, { error: "There is nothing to withdraw." });

        const now = new Date().toISOString();
        const bank = {
          bankName: teacher.bankName,
          bankCode: teacher.bankCode,
          accountNumber: teacher.accountNumber,
          accountName: teacher.accountName,
          updatedAt: now,
        };
        // One row per month, so two clicks cannot withdraw it twice
        const saved = statement.payout
          ? await db
              .update(payouts)
              .set({ ...bank, status: "requested", note: "", providerId: "" })
              .where(and(eq(payouts.id, statement.payout.id), eq(payouts.status, "failed")))
              .returning()
          : await db
              .insert(payouts)
              .values({
                ...bank,
                id: `out_${crypto.randomUUID().slice(0, 12)}`,
                reference: generatePaymentReference("PAY"),
                teacherId: teacher.id,
                month: statement.month,
                currency: statement.currency,
                lessons: statement.lessons,
                gross: statement.gross,
                fee: statement.fee,
                amount: statement.net,
                createdAt: now,
              })
              .onConflictDoNothing()
              .returning();
        const payout = saved[0];
        if (!payout) return status(409, { error: "You have already withdrawn this month." });
        await sendAndLogEmail(db, {
          recipient: getAdminNotificationEmail(),
          subject: `Withdrawal requested: ${teacher.fullName}, ${formatMoney(payout.amount, payout.currency as Currency)}`,
          body: `${teacher.fullName} asks to withdraw ${formatMoney(payout.amount, payout.currency as Currency)} for ${payout.month} (${payout.lessons} lessons, all marked as done).\n\nReference: ${payout.reference}\n\nThe bank details are at ${appUrl}/admin under Money.`,
          kind: "admin_withdrawal",
        });
        return { ok: true, status: payout.status, amount: payout.amount, currency: payout.currency };
      },
    );
}
