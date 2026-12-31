import { expect, test } from "bun:test";
import { currentMonth, monthName, opensOn } from "./teaching.ts";

test("months follow the calendar in Lagos", () => {
  expect(currentMonth(Date.parse("2026-12-31T22:59:00Z"))).toBe("2026-12");
  expect(currentMonth(Date.parse("2026-12-31T23:01:00Z"))).toBe("2027-01");
  expect(monthName("2026-12")).toBe("December 2026");
  expect(opensOn("2026-12")).toBe("1 January");
});
