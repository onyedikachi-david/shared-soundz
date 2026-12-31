import { and, eq, gt, inArray, ne, or } from "drizzle-orm";
import { FIRST_LESSON_HOUR, LAST_LESSON_HOUR } from "@shared-soundz/core";
import {
  lessonSessions,
  programmes,
  registrations,
  type SharedSoundzDb,
  type teachers,
} from "@shared-soundz/db";
import {
  buildLessonStarts,
  isValidTimeZone,
  LESSON_NOTICE_MS,
  matchWeekdays,
  planLessons,
  programmeSchedule,
  zoneOffsetMs,
} from "./meet.ts";

type Registration = typeof registrations.$inferSelect;
type Programme = typeof programmes.$inferSelect | undefined;
type Teacher = typeof teachers.$inferSelect;
export interface LessonTimes {
  days: string;
  time: string;
}
export interface Busy {
  studentName: string;
  start: string;
  end: string;
}

/** How long a chosen teacher's times are kept while the student pays. Checkouts last an hour. */
export const HOLD_MS = 65 * 60_000;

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

/**
 * When each teacher is taken: lessons still to come, and the times of students who are paying now.
 * `except` leaves out one enrolment, or every unpaid one of a single account.
 */
export async function busyTimes(
  db: SharedSoundzDb,
  except: { registrationId?: string; unpaidOf?: string } = {},
): Promise<Map<string, Busy[]>> {
  const now = new Date().toISOString();
  const skip = except.registrationId ?? "";
  const [booked, planned] = await Promise.all([
    db
      .select({
        teacherId: lessonSessions.teacherId,
        studentName: registrations.fullName,
        start: lessonSessions.scheduledStart,
        end: lessonSessions.scheduledEnd,
      })
      .from(lessonSessions)
      .innerJoin(registrations, eq(lessonSessions.registrationId, registrations.id))
      .where(
        and(
          ne(registrations.id, skip),
          ne(registrations.enrolmentStatus, "cancelled"),
          gt(lessonSessions.scheduledEnd, now),
        ),
      ),
    db
      .select({ reg: registrations, prog: programmes, lessonId: lessonSessions.id })
      .from(registrations)
      .leftJoin(programmes, eq(programmes.id, registrations.programmeId))
      .leftJoin(lessonSessions, eq(lessonSessions.registrationId, registrations.id))
      .where(
        and(
          ne(registrations.id, skip),
          ne(registrations.enrolmentStatus, "cancelled"),
          or(
            gt(registrations.holdUntil, now),
            // Approved a moment ago, with its lessons about to be saved
            and(eq(registrations.scheduleStatus, "approved"), eq(registrations.paymentStatus, "paid")),
          ),
        ),
      ),
  ]);

  const byTeacher = new Map<string, Busy[]>();
  const add = (teacherId: string | null, busy: Busy) => {
    if (!teacherId) return;
    const list = byTeacher.get(teacherId);
    if (list) list.push(busy);
    else byTeacher.set(teacherId, [busy]);
  };
  for (const { teacherId, ...busy } of booked) add(teacherId, busy);
  for (const { reg, prog, lessonId } of planned) {
    if (lessonId) continue;
    if (reg.paymentStatus !== "paid" && except.unpaidOf && reg.userId === except.unpaidOf) continue;
    for (const lesson of planLessons(reg, prog ?? undefined)) {
      add(reg.assignedTeacherId, { studentName: reg.fullName, ...lesson });
    }
  }
  return byTeacher;
}

const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  a.start < b.end && b.start < a.end;

/** The first time during this term that the teacher already gives to another student, if any. */
export async function findTeacherClash(
  db: SharedSoundzDb,
  reg: Registration,
  prog: Programme,
  teacherId: string,
): Promise<Busy | null> {
  const busy = (await busyTimes(db, { registrationId: reg.id })).get(teacherId) ?? [];
  const existing = await db
    .select({ start: lessonSessions.scheduledStart, end: lessonSessions.scheduledEnd })
    .from(lessonSessions)
    .where(eq(lessonSessions.registrationId, reg.id));
  const wanted = existing.length > 0 ? existing : planLessons(reg, prog);
  return busy.find((b) => wanted.some((w) => overlaps(w, b))) ?? null;
}

export function parseSlots(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? cleanSlots(parsed.map(String)) : [];
  } catch {
    return [];
  }
}

/** Keeps real "day-hour" cells, once each. */
export const cleanSlots = (slots: string[]): string[] =>
  [...new Set(slots)].filter((slot) => {
    const m = /^([0-6])-(\d{1,2})$/.exec(slot);
    return m !== null && Number(m[2]) >= FIRST_LESSON_HOUR && Number(m[2]) <= LAST_LESSON_HOUR;
  });

/** Whether every hour a lesson touches is one the teacher offers, on the teacher's own clock. */
function isOffered(offered: Set<string>, timeZone: string, start: number, end: number): boolean {
  const offset = zoneOffsetMs(start, timeZone);
  const hour = 3_600_000;
  for (let at = Math.floor((start + offset) / hour) * hour; at < end + offset; at += hour) {
    const wall = new Date(at);
    if (!offered.has(`${wall.getUTCDay()}-${wall.getUTCHours()}`)) return false;
  }
  return true;
}

/**
 * The weekly slots each teacher can give a student for a whole term, as "day-hour" on the
 * student's clock. Clock changes are judged by the first lesson.
 */
export function openSlots(
  offers: Array<{ teacher: Teacher; busy: Busy[] }>,
  prog: Programme,
  studentZone: string,
): Map<string, string[]> {
  const { weeks, allottedMinutes } = programmeSchedule(prog);
  const length = allottedMinutes * 60_000;
  const after = new Date(Date.now() + LESSON_NOTICE_MS);
  const open = new Map<string, string[]>(offers.map((o) => [o.teacher.id, []]));
  const ready = offers.map(({ teacher, busy }) => ({
    id: teacher.id,
    offered: new Set(parseSlots(teacher.availability)),
    zone: isValidTimeZone(teacher.timezone) ? teacher.timezone : "Africa/Lagos",
    busy: busy.map((b) => [Date.parse(b.start), Date.parse(b.end)] as const),
  }));

  for (let day = 0; day < 7; day++) {
    for (let hour = FIRST_LESSON_HOUR; hour <= LAST_LESSON_HOUR; hour++) {
      const slot = { after, timeZone: studentZone, weekdays: [day], hours: hour, minutes: 0 };
      const first = buildLessonStarts({ ...slot, count: 1 })[0];
      if (!first) continue;
      const able = ready.filter((t) =>
        isOffered(t.offered, t.zone, first.getTime(), first.getTime() + length),
      );
      if (able.length === 0) continue;
      const term = buildLessonStarts({ ...slot, count: weeks }).map((d) => d.getTime());
      for (const t of able) {
        if (!term.some((s) => t.busy.some(([from, to]) => s < to && from < s + length))) {
          open.get(t.id)!.push(`${day}-${hour}`);
        }
      }
    }
  }
  return open;
}

/** The chosen times as "day-hour" cells, or null when they are not on the hour. */
export function slotsOf(times: LessonTimes): string[] | null {
  const m = /^(\d{1,2}):00 (AM|PM)$/.exec(times.time);
  if (!m) return null;
  const hour = (Number(m[1]) % 12) + (m[2] === "PM" ? 12 : 0);
  return matchWeekdays(times.days).map((day) => `${day}-${hour}`);
}

/** Lets go of times that this account is no longer paying for. */
export const releaseHolds = (db: SharedSoundzDb, userId: string) =>
  db
    .update(registrations)
    .set({ holdUntil: "" })
    .where(and(eq(registrations.userId, userId), inArray(registrations.paymentStatus, ["pending", "failed"])));
