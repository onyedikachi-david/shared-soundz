import { and, eq, gt, ne } from "drizzle-orm";
import {
  lessonSessions,
  type programmes,
  registrations,
  type SharedSoundzDb,
} from "@shared-soundz/db";
import { matchWeekdays, planLessons, programmeSchedule } from "./meet.ts";

type Registration = typeof registrations.$inferSelect;
type Programme = typeof programmes.$inferSelect | undefined;
export interface LessonTimes {
  days: string;
  time: string;
}

export const sameTimes = (a: LessonTimes, b: LessonTimes) => a.days === b.days && a.time === b.time;

/** Returns what is wrong with newly chosen times, or null when lessons can be booked from them. */
export function lessonTimesError(times: LessonTimes, prog: Programme): string | null {
  const { sessionsPerWeek } = programmeSchedule(prog);
  if (matchWeekdays(times.days).length !== sessionsPerWeek) {
    return `Choose ${sessionsPerWeek} lesson ${sessionsPerWeek === 1 ? "day" : "days"} a week for this course.`;
  }
  if (!/^(1[0-2]|[1-9]):[0-5]\d (AM|PM)$/.test(times.time)) return "Choose a start time.";
  return null;
}

/** The first lesson the teacher already gives another student during this term, if any. */
export async function findTeacherClash(
  db: SharedSoundzDb,
  reg: Registration,
  prog: Programme,
  teacherId: string,
): Promise<{ studentName: string; start: string } | null> {
  const booked = await db
    .select({
      studentName: registrations.fullName,
      start: lessonSessions.scheduledStart,
      end: lessonSessions.scheduledEnd,
    })
    .from(lessonSessions)
    .innerJoin(registrations, eq(lessonSessions.registrationId, registrations.id))
    .where(
      and(
        eq(registrations.assignedTeacherId, teacherId),
        ne(registrations.id, reg.id),
        ne(registrations.enrolmentStatus, "cancelled"),
        gt(lessonSessions.scheduledEnd, new Date().toISOString()),
      ),
    );
  const existing = await db
    .select({ start: lessonSessions.scheduledStart, end: lessonSessions.scheduledEnd })
    .from(lessonSessions)
    .where(eq(lessonSessions.registrationId, reg.id));
  const wanted = existing.length > 0 ? existing : planLessons(reg, prog);
  return booked.find((b) => wanted.some((w) => w.start < b.end && b.start < w.end)) ?? null;
}
