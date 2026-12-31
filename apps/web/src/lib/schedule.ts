import { parseProgrammeSchedule } from "@shared-soundz/core";
import type { ProgrammeDto } from "./api.ts";

/** Students, or the parents booking for them, may ask for any day and any of these start times. */
export const LESSON_DAYS = [1, 2, 3, 4, 5, 6, 0];
export const DAY_PARTS = [
  { id: "morning", label: "Morning", hours: [6, 7, 8, 9, 10, 11] },
  { id: "afternoon", label: "Afternoon", hours: [12, 13, 14, 15, 16] },
  { id: "evening", label: "Evening", hours: [17, 18, 19, 20, 21, 22] },
] as const;

const LESSON_HOURS: number[] = DAY_PARTS.flatMap((p) => [...p.hours]);
export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const PRIORITY_TIMEZONES = [
  "Africa/Lagos",
  "Europe/London",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "America/Toronto",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Dubai",
  "Africa/Johannesburg",
  "Africa/Nairobi",
  "Australia/Sydney",
];

export const SCHOOL_TIMEZONE = "Africa/Lagos";

export interface LessonSlots {
  days: number[];
  hour: number | null;
}

export function detectTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || SCHOOL_TIMEZONE;
}

/** The zone saved on an account when it is a real one, otherwise the browser's. */
export const timezoneFor = (user: { timezone: string } | null | undefined): string =>
  user && isTimezone(user.timezone) ? user.timezone : detectTimezone();

export function isTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz !== "";
  } catch {
    return false;
  }
}

/** Every time zone for a menu, common ones first. */
export function timezoneOptions(current: string) {
  let all: string[] = [];
  try {
    all = Intl.supportedValuesOf("timeZone");
  } catch {
    // Older browsers only get the common ones
  }
  // Browsers can report a zone that is missing from their own list, such as "UTC"
  return [...new Set([current, ...PRIORITY_TIMEZONES, ...all])].map((tz) => ({
    value: tz,
    label: tz,
    keywords: tz.replace(/[_/]/g, " "),
  }));
}

export function scheduleOf(p: Pick<ProgrammeDto, "duration" | "lessonFrequency">) {
  return parseProgrammeSchedule(p.duration, p.lessonFrequency);
}

type CourseKey = Pick<ProgrammeDto, "id" | "instrument" | "tier">;
type NamedCourse = CourseKey & Pick<ProgrammeDto, "title">;

const sharesLevel = (course: CourseKey, all: CourseKey[]) =>
  all.some(
    (p) => p.id !== course.id && p.instrument === course.instrument && p.tier === course.tier,
  );

const levelName = (course: CourseKey) =>
  course.tier.charAt(0).toUpperCase() + course.tier.slice(1);

/** "Beginner", or the saved title when another course has the same instrument and level. */
export const courseLabel = (course: NamedCourse, all: CourseKey[]): string =>
  sharesLevel(course, all) ? course.title : levelName(course);

/** The same with its instrument: "Beginner piano", or the saved title. */
export const courseName = (course: NamedCourse, all: CourseKey[]): string =>
  sharesLevel(course, all) ? course.title : `${levelName(course)} ${course.instrument}`;

const joinWords = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

const inWeekOrder = (days: number[]) => LESSON_DAYS.filter((d) => days.includes(d));

/** "Tuesday and Thursday", the wording the server reads back into weekdays. */
export const formatDays = (days: number[], suffix = "") =>
  joinWords(inWeekOrder(days).map((d) => DAY_NAMES[d] + suffix));

export const formatHour = (hour: number) => `${hour % 12 || 12}${hour < 12 ? "am" : "pm"}`;

/** "6:00 PM", the wording the server reads back into a start time. */
export const formatStartTime = (hour: number) =>
  `${hour % 12 || 12}:00 ${hour < 12 ? "AM" : "PM"}`;

/** Reads stored wording such as "Tuesday and Thursday" and "6:00 PM" back into slots. */
export function slotsFromText(days: string, time: string): LessonSlots {
  const m = time.match(/^(\d{1,2})(?::\d{2})?\s*(am|pm)/i);
  return {
    days: LESSON_DAYS.filter((d) => days.toLowerCase().includes(DAY_NAMES[d]!.toLowerCase())),
    hour: m ? (Number(m[1]) % 12) + (m[2]!.toLowerCase() === "pm" ? 12 : 0) : null,
  };
}

/**
 * Pressing a free slot moves the shared start time there and adds the day, letting go of the
 * day chosen first once the week is full. Pressing a chosen slot removes it.
 */
export function pressSlot(slots: LessonSlots, day: number, hour: number, perWeek: number): LessonSlots {
  if (slots.hour === hour && slots.days.includes(day)) {
    return { ...slots, days: slots.days.filter((d) => d !== day) };
  }
  const days = slots.days.includes(day) ? slots.days : [...slots.days, day];
  return { hour, days: days.slice(-perWeek) };
}

/** Whether a teacher has every chosen day open at the chosen time. */
export const isFreeAt = (open: string[], slots: LessonSlots): boolean =>
  slots.hour !== null && slots.days.every((d) => open.includes(`${d}-${slots.hour}`));

/** Trims or tops up the chosen days to match a programme's lessons per week. */
export function fitDays(days: number[], perWeek: number): number[] {
  const fitted = days.slice(-perWeek);
  for (const d of [2, 4, 6, 1, 3, 5]) {
    if (fitted.length < perWeek && !fitted.includes(d)) fitted.push(d);
  }
  return fitted;
}

function wallClock(at: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    })
      .formatToParts(at)
      .map((p) => [p.type, Number(p.value)]),
  ) as Record<"year" | "month" | "day" | "hour" | "minute", number>;
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
}

/** The real moment a clock in the zone shows the wanted time, given as if it were UTC. */
function instantOf(wanted: number, timeZone: string): number {
  // Two passes settle the offset on either side of a clock change
  let instant = wanted;
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    guess = instant;
    instant += wanted - wallClock(new Date(instant), timeZone);
  }
  // Clocks going forward skip this time. Use the moment just after, as the server does.
  return wallClock(new Date(instant), timeZone) === wanted ? instant : Math.max(guess, instant);
}

/** Turns "2027-01-05" and "18:00" on a clock in the zone into an ISO timestamp. */
export const wallTimeToInstant = (date: string, time: string, timeZone: string): string =>
  new Date(instantOf(Date.parse(`${date}T${time}:00Z`), timeZone)).toISOString();

/** "Tue 5 January, 6:00 pm" */
export function formatInstant(iso: string, timeZone: string): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    timeZone,
  });
  const time = at.toLocaleTimeString("en-GB", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  });
  return `${day.replace(",", "")}, ${time}`;
}

/** What the next lesson's start time reads as on a clock in Lagos, or null when it is the same. */
export function timeInLagos(
  slots: LessonSlots,
  timeZone: string,
  now = new Date(),
): string | null {
  const { hour } = slots;
  if (hour === null || slots.days.length === 0) return null;
  const today = new Date(wallClock(now, timeZone));
  let wanted = 0;
  let instant = 0;
  // Today counts too, until its start time has passed
  for (let ahead = 0; ahead <= 7 && instant <= now.getTime(); ahead++) {
    if (!slots.days.includes((today.getUTCDay() + ahead) % 7)) continue;
    wanted = Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate() + ahead,
      hour,
    );
    instant = instantOf(wanted, timeZone);
  }

  const lagos = new Date(wallClock(new Date(instant), SCHOOL_TIMEZONE));
  if (lagos.getTime() === wanted) return null;
  const minutes = lagos.getUTCMinutes();
  const h = lagos.getUTCHours();
  const clock = minutes
    ? `${h % 12 || 12}:${String(minutes).padStart(2, "0")}${h < 12 ? "am" : "pm"}`
    : formatHour(h);
  const shift = lagos.getUTCDate() - new Date(wanted).getUTCDate();
  if (shift === 0) return clock;
  return `${clock} the ${lagos.getTime() > wanted ? "next" : "previous"} day`;
}

export function registerLink(
  programmeId: string,
  slots: LessonSlots,
  timeZone: string,
  teacherId = "",
): string {
  const q = new URLSearchParams({ programme: programmeId, tz: timeZone });
  if (slots.days.length) q.set("days", inWeekOrder(slots.days).join("-"));
  if (slots.hour !== null) q.set("time", String(slots.hour));
  if (teacherId) q.set("teacher", teacherId);
  return `/academy/register?${q}`;
}

/** Reads the choices made on the homepage back out of an enrolment link. */
export function slotsFromQuery(q: URLSearchParams): LessonSlots {
  const hour = q.has("time") ? Number(q.get("time")) : null;
  return {
    days: [...new Set((q.get("days") ?? "").match(/\d+/g)?.map(Number))].filter((d) =>
      LESSON_DAYS.includes(d),
    ),
    hour: hour !== null && LESSON_HOURS.includes(hour) ? hour : null,
  };
}
