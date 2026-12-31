import { describe, expect, test } from "bun:test";
import { buildLessonStarts, parsePreferredDays, parsePreferredTime } from "../../../server/src/services/meet.ts";
import {
  courseLabel,
  courseName,
  fitDays,
  formatDays,
  formatStartTime,
  pressSlot,
  registerLink,
  scheduleOf,
  slotsFromQuery,
  slotsFromText,
  timeInLagos,
  wallTimeToInstant,
} from "./schedule.ts";

const winter = new Date("2027-01-05T12:00:00Z");
const summer = new Date("2027-07-06T12:00:00Z");

describe("lesson timetable", () => {
  test("the server books exactly the days and times chosen", () => {
    for (const days of [[2, 4], [1, 6], [1, 3, 5], [6, 2, 4], [0, 3], [0, 6]]) {
      const read = parsePreferredDays(formatDays(days), days.length);
      expect(read).toEqual([...days].sort());
    }
    for (const hour of [6, 11, 12, 13, 18, 22]) {
      expect(parsePreferredTime(formatStartTime(hour))).toEqual({ hours: hour, minutes: 0 });
    }
  });

  test("stored times read back as the same slots", () => {
    for (const slots of [{ days: [1, 5], hour: 6 }, { days: [2, 0], hour: 12 }, { days: [6], hour: 22 }]) {
      expect(slotsFromText(formatDays(slots.days), formatStartTime(slots.hour))).toEqual(slots);
    }
  });

  test("a moved lesson keeps the wall-clock time chosen, across clock changes", () => {
    expect(wallTimeToInstant("2027-03-27", "18:00", "Europe/London")).toBe("2027-03-27T18:00:00.000Z");
    expect(wallTimeToInstant("2027-03-28", "18:30", "Europe/London")).toBe("2027-03-28T17:30:00.000Z");
    expect(wallTimeToInstant("2027-01-05", "22:00", "America/New_York")).toBe("2027-01-06T03:00:00.000Z");
    expect(wallTimeToInstant("2027-01-05", "06:00", "Africa/Lagos")).toBe("2027-01-05T05:00:00.000Z");
  });

  test("Lagos time follows clock changes and midnight", () => {
    const at = (hour: number) => ({ days: [2], hour });
    expect(timeInLagos(at(18), "Africa/Lagos", winter)).toBeNull();
    expect(timeInLagos(at(18), "Europe/London", winter)).toBe("7pm");
    expect(timeInLagos(at(18), "Europe/London", summer)).toBeNull();
    expect(timeInLagos(at(18), "America/New_York", winter)).toBe("12am the next day");
    expect(timeInLagos(at(8), "Australia/Sydney", winter)).toBe("10pm the previous day");
    expect(timeInLagos(at(18), "Asia/Kolkata", winter)).toBe("1:30pm");
  });

  test("Lagos time counts today until the lesson time has passed", () => {
    const sunday = { days: [0], hour: 18 };
    // London clocks go forward on 28 March 2027
    expect(timeInLagos(sunday, "Europe/London", new Date("2027-03-21T12:00:00Z"))).toBe("7pm");
    expect(timeInLagos(sunday, "Europe/London", new Date("2027-03-21T19:00:00Z"))).toBeNull();
  });

  test("a time skipped by a clock change moves later, never to the day before", () => {
    const expected = "2027-09-05T04:30:00.000Z";
    expect(wallTimeToInstant("2027-09-05", "00:30", "America/Santiago")).toBe(expected);
    const [server] = buildLessonStarts({
      after: new Date("2027-09-04T00:00:00Z"),
      timeZone: "America/Santiago",
      weekdays: [0],
      hours: 0,
      minutes: 30,
      count: 1,
    });
    expect(server?.toISOString()).toBe(expected);
  });

  test("lessons per week can be written in the owner's own words", () => {
    const perWeek = (lessonFrequency: string) =>
      scheduleOf({ duration: "12 weeks", lessonFrequency }).sessionsPerWeek;
    expect(perWeek("1 lesson per week (45 mins)")).toBe(1);
    expect(perWeek("3 classes a week")).toBe(3);
    expect(perWeek("2 sessions per week (45 mins each)")).toBe(2);
  });

  test("courses of the same level are told apart by title", () => {
    const course = { id: "a", instrument: "piano", tier: "beginner", title: "Piano for kids" };
    expect(courseLabel(course, [course])).toBe("Beginner");
    expect(courseLabel(course, [course, { ...course, id: "b" }])).toBe("Piano for kids");
    expect(courseName({ ...course, title: "Beginner" }, [course])).toBe("Beginner piano");
    expect(courseName(course, [course, { ...course, id: "b" }])).toBe("Piano for kids");
  });

  test("pressing slots keeps one start time and the right number of days", () => {
    let s = pressSlot({ days: [], hour: null }, 2, 18, 2);
    s = pressSlot(s, 4, 17, 2);
    expect(s).toEqual({ days: [2, 4], hour: 17 });
    expect(pressSlot(s, 6, 17, 2).days).toEqual([4, 6]);
    expect(pressSlot(s, 4, 17, 2).days).toEqual([2]);
    expect(fitDays([1, 4], 3)).toEqual([1, 4, 2]);
    expect(fitDays([1, 4, 5], 2)).toEqual([4, 5]);
  });

  test("choices survive the trip to the enrolment form, and bad links are ignored", () => {
    const link = registerLink("p1", { days: [4, 2], hour: 18 }, "Europe/London");
    const q = new URLSearchParams(link.split("?")[1]);
    expect(slotsFromQuery(q)).toEqual({ days: [2, 4], hour: 18 });
    expect(q.get("tz")).toBe("Europe/London");
    expect(slotsFromQuery(new URLSearchParams("days=9-x-2-2&time=99"))).toEqual({
      days: [2],
      hour: null,
    });
    expect(slotsFromQuery(new URLSearchParams("")).days).toEqual([]);
  });
});
