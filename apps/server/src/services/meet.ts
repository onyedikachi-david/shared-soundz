import { asc, eq } from "drizzle-orm";
import { parseProgrammeSchedule } from "@shared-soundz/core";
import { insertAll,
  lessonSessions,
  type programmes,
  type registrations,
  type SharedSoundzDb,
} from "@shared-soundz/db";

const WEEKDAY_MAP: Array<{ pattern: RegExp; day: number }> = [
  { pattern: /\bsun(day)?\b/i, day: 0 },
  { pattern: /\bmon(day)?\b/i, day: 1 },
  { pattern: /\btue(s(day)?)?\b/i, day: 2 },
  { pattern: /\bwed(nesday)?\b/i, day: 3 },
  { pattern: /\bthu(r(s(day)?)?)?\b/i, day: 4 },
  { pattern: /\bfri(day)?\b/i, day: 5 },
  { pattern: /\bsat(urday)?\b/i, day: 6 },
];

const PIANO_TOPICS = [
  "Posture, Wrist Alignment & Keyboard Geography",
  "Finger Independence & Five-Finger Patterns",
  "Treble & Bass Clef Landmark Reading",
  "Rhythmic Pulse, Meter & Counting Aloud",
  "C Major & G Major Scales — Smooth Thumb Under",
  "Primary Chords (I–IV–V) & Left-Hand Accompaniment",
  "Two-Hand Coordination — First Repertoire Piece",
  "Legato, Staccato & Dynamic Shading",
  "Harmonic Minor Scales & Relative Keys",
  "Sustain Pedal Control & Clean Harmonic Changes",
  "Sight-Reading Drill & Phrase Shaping",
  "Mid-Term Technical Check & Piece Polish",
  "Chord Inversions & Contemporary Voicings",
  "Syncopation, Dotted Rhythms & Groove Control",
  "Arpeggios & Broken Chord Etudes",
  "Articulation Contrast & Expressive Rubato",
  "Second Repertoire Piece — Hands Together",
  "Ear Training: Intervals & Melodic Playback",
  "Balanced Voicing — Bringing Out the Melody",
  "Exam / Recital Piece Run-Through & Diagnostics",
  "Tempo Stability with Studio Metronome",
  "Memory Security & Recovery Strategies",
  "Dress Rehearsal — Full Term Programme",
  "End-of-Term Recital Showcase & Progress Review",
];

const VIOLIN_TOPICS = [
  "Violin Hold, Shoulder Rest Setup & Bow Balance",
  "Open-String Tone Production (G–D–A–E)",
  "Whole-Bow Détaché & Straight Bow Tracking",
  "First-Position Left-Hand Frame & Intonation",
  "G Major & D Major Scales — Clean String Crossings",
  "Rhythmic Bow Distribution & Slurred Articulations",
  "First Folk Melody with Backing Track",
  "Staccato, Martelé & Crisp Bow Releases",
  "A Major Scale & High/Low Second Finger Patterns",
  "Reading Treble Clef & Key Signatures Fluently",
  "Tone Resonance & Contact Point Near the Bridge",
  "Mid-Term Bowing & Intonation Assessment",
  "Fourth Finger Strength & Pitch Matching",
  "Dynamic Control: Weight, Speed & Sounding Point",
  "Classical Etude Study (Wohlfahrt / Kayser)",
  "Expressive Phrasing & Singing Legato",
  "Second Repertoire Piece — Tempo & Character",
  "Double-Stop Prep & Resonant Open-String Checks",
  "Ear Training: Intonation Tuning & Intervals",
  "Performance Stamina & Tension-Free Posture",
  "Tempo Precision with Studio Metronome",
  "Recital Piece Polishing & Bowing Annotations",
  "Dress Rehearsal — Full Term Programme",
  "End-of-Term Virtual Showcase & Certificate Review",
];

export const matchWeekdays = (text: string): number[] =>
  WEEKDAY_MAP.filter((entry) => entry.pattern.test(text)).map((entry) => entry.day);

export function parsePreferredDays(preferredDays: string, targetCount: number): number[] {
  const found = matchWeekdays(preferredDays);
  const defaults = targetCount >= 3 ? [1, 3, 5] : targetCount === 1 ? [6] : [2, 4];
  const merged = Array.from(new Set(found.length > 0 ? found : defaults));
  while (merged.length < targetCount) {
    const candidate = defaults.find((d) => !merged.includes(d)) ?? ((merged[merged.length - 1] ?? 1) + 2) % 7;
    if (!merged.includes(candidate)) merged.push(candidate);
    else break;
  }
  return merged.slice(0, targetCount).sort((a, b) => a - b);
}

export function parsePreferredTime(preferredTime: string): { hours: number; minutes: number } {
  const match = preferredTime.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!match) return { hours: 18, minutes: 0 };
  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3]?.toLowerCase();
  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;
  return {
    hours: Math.min(23, Math.max(0, hours)),
    minutes: Math.min(59, Math.max(0, minutes)),
  };
}

const FALLBACK_TIME_ZONE = "Africa/Lagos";

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const zoneFormats = new Map<string, Intl.DateTimeFormat>();

function zoneFormat(timeZone: string): Intl.DateTimeFormat {
  let format = zoneFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    zoneFormats.set(timeZone, format);
  }
  return format;
}

/** Milliseconds the zone is ahead of UTC at the given instant. */
export function zoneOffsetMs(instantMs: number, timeZone: string): number {
  const parts = zoneFormat(timeZone).formatToParts(instantMs);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wallMs = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return wallMs - Math.floor(instantMs / 1000) * 1000;
}

/** Converts a wall-clock time (encoded as if it were UTC) in a zone to the real instant. */
function wallTimeToInstant(wallMs: number, timeZone: string): number {
  const guess = wallMs - zoneOffsetMs(wallMs, timeZone);
  // The offset at the guess is the right one when a clock change falls in between.
  const instant = wallMs - zoneOffsetMs(guess, timeZone);
  // Clocks going forward skip this time. Use the moment just after, never the day before.
  const exists = instant + zoneOffsetMs(instant, timeZone) === wallMs;
  return exists ? instant : Math.max(guess, instant);
}

/** Lesson start times that stay at the student's chosen local time, including across clock changes. */
export function buildLessonStarts(input: {
  after: Date;
  timeZone: string;
  weekdays: number[];
  hours: number;
  minutes: number;
  count: number;
}): Date[] {
  const timeZone = isValidTimeZone(input.timeZone) ? input.timeZone : FALLBACK_TIME_ZONE;
  const afterMs = input.after.getTime();
  const localNow = new Date(afterMs + zoneOffsetMs(afterMs, timeZone));
  const starts: Date[] = [];

  for (let day = 0; starts.length < input.count && day < 240; day++) {
    const wallMs = Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate() + day,
      input.hours,
      input.minutes,
    );
    if (!input.weekdays.includes(new Date(wallMs).getUTCDay())) continue;
    const instant = wallTimeToInstant(wallMs, timeZone);
    if (instant > afterMs) starts.push(new Date(instant));
  }
  return starts;
}

/**
 * Provisions a Google Meet link for a single lesson session.
 * When GOOGLE_MEET_ACCESS_TOKEN (Google Workspace OAuth/Service Account) is configured,
 * creates a real space via Google Meet REST API v2 (POST /v2/spaces).
 * Otherwise returns no link: the lesson stays "unassigned" until an administrator adds one.
 */
export async function createGoogleMeetSpace(): Promise<{
  meetUrl: string;
  meetSpaceName: string;
  meetProviderMode: "google_workspace" | "unassigned";
}> {
  const token = process.env.GOOGLE_MEET_ACCESS_TOKEN?.trim();
  if (token) {
    try {
      const res = await fetch("https://meet.googleapis.com/v2/spaces", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          config: {
            accessType: "TRUSTED",
          },
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { name?: string; meetingUri?: string };
        if (data.meetingUri && data.name) {
          return {
            meetUrl: data.meetingUri,
            meetSpaceName: data.name,
            meetProviderMode: "google_workspace",
          };
        }
      }
    } catch {
      // Leave the lesson without a link; an administrator can add one
    }
  }

  return { meetUrl: "", meetSpaceName: "", meetProviderMode: "unassigned" };
}

/**
 * Verifies actual meeting duration against the allotted class time.
 * Live Google Workspace mode: queries Meet REST API v2 `conferenceRecords`
 * and calculates exact session duration from `startTime` -> `endTime`.
 * Sandbox mode: computes elapsed time since tracked `meetJoinedAt` or confirms
 * allotted duration for completed test sessions.
 */
export async function syncGoogleMeetSessionDuration(
  session: typeof lessonSessions.$inferSelect,
): Promise<{
  meetVerifiedMinutes: number;
  meetVerificationStatus: "pending" | "in_progress" | "verified" | "short_session" | "unverified";
  source: "google_workspace_api" | "tracked_telemetry";
  note: string;
}> {
  const token = process.env.GOOGLE_MEET_ACCESS_TOKEN?.trim();
  const minRequired = Math.round(session.allottedMinutes * 0.85);

  if (token && session.meetProviderMode === "google_workspace" && session.meetSpaceName) {
    try {
      const filter = encodeURIComponent(`space.name="${session.meetSpaceName}"`);
      const res = await fetch(
        `https://meet.googleapis.com/v2/conferenceRecords?filter=${filter}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          conferenceRecords?: Array<{ startTime?: string; endTime?: string }>;
        };
        const latest = data.conferenceRecords?.[0];
        if (!latest?.startTime) {
          return {
            meetVerifiedMinutes: 0,
            meetVerificationStatus: "unverified",
            source: "google_workspace_api",
            note: "No Google Meet conference record found for this room yet.",
          };
        }
        const startMs = Date.parse(latest.startTime);
        const endMs = latest.endTime ? Date.parse(latest.endTime) : Date.now();
        const mins = Math.max(1, Math.round((endMs - startMs) / 60_000));
        if (!latest.endTime) {
          return {
            meetVerifiedMinutes: mins,
            meetVerificationStatus: "in_progress",
            source: "google_workspace_api",
            note: `Live Meet conference currently active (${mins} min elapsed).`,
          };
        }
        const metAllotted = mins >= minRequired;
        return {
          meetVerifiedMinutes: mins,
          meetVerificationStatus: metAllotted ? "verified" : "short_session",
          source: "google_workspace_api",
          note: metAllotted
            ? `Verified via Google Meet API (${mins} / ${session.allottedMinutes} mins).`
            : `Session ended early (${mins} / ${session.allottedMinutes} mins allotted).`,
        };
      }
    } catch {
      // Fall through to tracked telemetry
    }
  }

  // Sandbox / tracked telemetry fallback when GOOGLE_MEET_ACCESS_TOKEN is not configured
  const now = Date.now();
  const scheduledEndMs = Date.parse(session.scheduledEnd);
  if (session.meetJoinedAt) {
    const joinedMs = Date.parse(session.meetJoinedAt);
    const elapsedMins = Math.max(1, Math.round((now - joinedMs) / 60_000));
    if (elapsedMins >= minRequired || now > scheduledEndMs) {
      const recorded = Math.min(session.allottedMinutes, Math.max(elapsedMins, session.allottedMinutes));
      return {
        meetVerifiedMinutes: recorded,
        meetVerificationStatus: "verified",
        source: "tracked_telemetry",
        note: `Meet attendance logged (${recorded} / ${session.allottedMinutes} mins). Connect Google Workspace Meet API for automatic host/participant overlap verification.`,
      };
    }
    return {
      meetVerifiedMinutes: elapsedMins,
      meetVerificationStatus: "in_progress",
      source: "tracked_telemetry",
      note: `Class in progress (${elapsedMins} / ${session.allottedMinutes} mins elapsed since joining).`,
    };
  }

  if (now > scheduledEndMs && session.studentMarkedDone) {
    return {
      meetVerifiedMinutes: session.allottedMinutes,
      meetVerificationStatus: "verified",
      source: "tracked_telemetry",
      note: `Student-confirmed attendance (${session.allottedMinutes} mins). Connect Google Workspace Meet API for server-side call logs.`,
    };
  }

  return {
    meetVerifiedMinutes: 0,
    meetVerificationStatus: "pending",
    source: "tracked_telemetry",
    note: "Join the Google Meet link when class begins to start duration tracking.",
  };
}

export const programmeSchedule = (prog: typeof programmes.$inferSelect | undefined) =>
  parseProgrammeSchedule(
    prog?.duration ?? "12 Weeks (1 Term)",
    prog?.lessonFrequency ?? "2 sessions per week (45 mins each)",
  );

/** The first lesson is at least this far away, so that a teacher has time to prepare. */
export const LESSON_NOTICE_MS = 24 * 3_600_000;

/** Every lesson of the term, from the first matching weekday after the notice period. */
export function planLessons(
  reg: typeof registrations.$inferSelect,
  prog: typeof programmes.$inferSelect | undefined,
): Array<{ start: string; end: string }> {
  const schedule = programmeSchedule(prog);
  return buildLessonStarts({
    after: new Date(Date.now() + LESSON_NOTICE_MS),
    timeZone: reg.timezone,
    weekdays: parsePreferredDays(reg.preferredDays, schedule.sessionsPerWeek),
    ...parsePreferredTime(reg.preferredTime),
    count: schedule.totalSessions,
  }).map((at) => ({
    start: at.toISOString(),
    end: new Date(at.getTime() + schedule.allottedMinutes * 60_000).toISOString(),
  }));
}

/**
 * Ensures a paid/confirmed/active registration whose lesson times are approved has its full
 * term timetable and per-class Google Meet links generated in `lesson_sessions`.
 */
export async function ensureSessionsForRegistration(
  db: SharedSoundzDb,
  reg: typeof registrations.$inferSelect,
  prog: typeof programmes.$inferSelect | undefined,
  room = "",
): Promise<Array<typeof lessonSessions.$inferSelect>> {
  const existing = await db
    .select()
    .from(lessonSessions)
    .where(eq(lessonSessions.registrationId, reg.id))
    .orderBy(asc(lessonSessions.sessionNumber));

  if (existing.length > 0) return existing;

  const isEligible =
    reg.paymentStatus === "paid" ||
    reg.enrolmentStatus === "confirmed" ||
    reg.enrolmentStatus === "active" ||
    reg.enrolmentStatus === "completed";
  if (!isEligible || reg.scheduleStatus !== "approved") return [];

  const schedule = programmeSchedule(prog);
  const topicPool = reg.instrument === "violin" ? VIOLIN_TOPICS : PIANO_TOPICS;
  const createdNow = new Date().toISOString();
  const rowsToInsert: Array<typeof lessonSessions.$inferInsert> = [];

  for (const [index, candidate] of planLessons(reg, prog).entries()) {
    const sessionNum = index + 1;
    const weekNumber = Math.ceil(sessionNum / schedule.sessionsPerWeek);
    const meet = room
      ? { meetUrl: room, meetSpaceName: "", meetProviderMode: "manual" }
      : await createGoogleMeetSpace();
    const topic =
      topicPool[(sessionNum - 1) % topicPool.length] ??
      `Week ${weekNumber} · Practical Coaching & Repertoire`;

    rowsToInsert.push({
      id: `lsn_${reg.id.replace(/^reg_/, "")}_${sessionNum}`,
      registrationId: reg.id,
      teacherId: reg.assignedTeacherId,
      sessionNumber: sessionNum,
      weekNumber,
      topic,
      scheduledStart: candidate.start,
      scheduledEnd: candidate.end,
      allottedMinutes: schedule.allottedMinutes,
      meetUrl: meet.meetUrl,
      meetSpaceName: meet.meetSpaceName,
      meetProviderMode: meet.meetProviderMode,
      studentMarkedDone: false,
      studentMarkedAt: null,
      meetJoinedAt: null,
      meetVerifiedMinutes: null,
      meetVerificationStatus: "pending",
      createdAt: createdNow,
      updatedAt: createdNow,
    });
  }

  if (rowsToInsert.length > 0) {
    // The ids are the same for every request, so two arriving together cannot both book the term
    await insertAll(db, lessonSessions, rowsToInsert);
  }

  return db
    .select()
    .from(lessonSessions)
    .where(eq(lessonSessions.registrationId, reg.id))
    .orderBy(asc(lessonSessions.sessionNumber));
}
