import { and, eq, gt, lt, ne, or } from "drizzle-orm";
import {
  lessonSessions,
  programmes,
  registrations,
  teachers,
  type SharedSoundzDb,
} from "@shared-soundz/db";
import { isValidTimeZone } from "./meet.ts";

type Lesson = typeof lessonSessions.$inferSelect;
type Registration = typeof registrations.$inferSelect;

const MAX_DAYS_AHEAD = 365;

export async function findLesson(db: SharedSoundzDb, id: string) {
  const [row] = await db
    .select({ lesson: lessonSessions, reg: registrations, teacher: teachers, prog: programmes })
    .from(lessonSessions)
    .innerJoin(registrations, eq(registrations.id, lessonSessions.registrationId))
    .leftJoin(teachers, eq(teachers.id, registrations.assignedTeacherId))
    .leftJoin(programmes, eq(programmes.id, registrations.programmeId))
    .where(eq(lessonSessions.id, id))
    .limit(1);
  return row;
}

/** Turns a requested start into the exact stored form, or null when a lesson cannot start then. */
export function parseNewStart(raw: string, now = Date.now()): string | null {
  const ms = Date.parse(raw);
  if (!/^\d{4}-\d{2}-\d{2}T.*Z$/.test(raw) || Number.isNaN(ms)) return null;
  if (ms <= now || ms > now + MAX_DAYS_AHEAD * 86_400_000) return null;
  return new Date(ms).toISOString();
}

export const lessonEnd = (lesson: Lesson, start: string) =>
  new Date(Date.parse(start) + lesson.allottedMinutes * 60_000).toISOString();

/** Another lesson that the same student or the same teacher already has at the new time. */
export async function findOverlap(
  db: SharedSoundzDb,
  lesson: Lesson,
  reg: Registration,
  start: string,
): Promise<{ sameStudent: boolean; studentName: string } | null> {
  const mine = eq(registrations.id, reg.id);
  const [hit] = await db
    .select({ regId: registrations.id, studentName: registrations.fullName })
    .from(lessonSessions)
    .innerJoin(registrations, eq(registrations.id, lessonSessions.registrationId))
    .where(
      and(
        ne(lessonSessions.id, lesson.id),
        ne(registrations.enrolmentStatus, "cancelled"),
        reg.assignedTeacherId
          ? or(mine, eq(registrations.assignedTeacherId, reg.assignedTeacherId))
          : mine,
        lt(lessonSessions.scheduledStart, lessonEnd(lesson, start)),
        gt(lessonSessions.scheduledEnd, start),
      ),
    )
    .limit(1);
  return hit ? { sameStudent: hit.regId === reg.id, studentName: hit.studentName } : null;
}

/** Moves the lesson, unless it changed since it was read. */
export async function moveLesson(
  db: SharedSoundzDb,
  lesson: Lesson,
  start: string,
): Promise<boolean> {
  const moved = await db
    .update(lessonSessions)
    .set({
      scheduledStart: start,
      scheduledEnd: lessonEnd(lesson, start),
      originalStart: lesson.originalStart || lesson.scheduledStart,
      requestedStart: "",
      moveNote: "",
      // Attendance recorded for the old time says nothing about the new one
      meetJoinedAt: null,
      meetVerifiedMinutes: null,
      meetVerificationStatus: "pending",
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(lessonSessions.id, lesson.id),
        eq(lessonSessions.scheduledStart, lesson.scheduledStart),
        eq(lessonSessions.studentMarkedDone, false),
      ),
    )
    .returning({ id: lessonSessions.id });
  return moved.length > 0;
}

export function formatLessonTime(iso: string, timeZone: string): string {
  const zone = isValidTimeZone(timeZone) ? timeZone : "Africa/Lagos";
  const at = new Date(iso);
  const day = at.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: zone,
  });
  const time = at.toLocaleTimeString("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: zone,
  });
  return `${day} at ${time} (${zone})`;
}
