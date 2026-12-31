import type { Currency } from "@shared-soundz/core";

export interface PayoutDto {
  id: string;
  reference: string;
  amount: number;
  status: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  transferId: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface StatementDto {
  teacherId: string;
  month: string;
  currency: Currency;
  lessons: number;
  taught: number;
  unticked: number;
  gross: number;
  fee: number;
  net: number;
  earned: number;
  status: "open" | "unticked" | "ready" | "requested" | "processing" | "paid" | "failed";
  payout: PayoutDto | null;
}

const LAGOS_MS = 3_600_000;

/** "2027-01", on a calendar in Lagos, which decides when a month can be withdrawn. */
export const currentMonth = (now = Date.now()) =>
  new Date(now + LAGOS_MS).toISOString().slice(0, 7);

const monthDate = (month: string) => new Date(`${month}-01T12:00:00Z`);

/** "January 2027" */
export const monthName = (month: string) =>
  monthDate(month).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** "1 February", the day a month opens for withdrawal. */
export function opensOn(month: string): string {
  const d = monthDate(month);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
}

export const lessonCount = (n: number) => `${n} ${n === 1 ? "lesson" : "lessons"}`;

/** What can be withdrawn or is still to come first, soonest at the top; then what is settled. */
export function splitStatements(all: StatementDto[]) {
  const settled = (s: StatementDto) => ["requested", "processing", "paid"].includes(s.status);
  return {
    due: all.filter((s) => !settled(s)).sort((a, b) => a.month.localeCompare(b.month)),
    withdrawn: all.filter(settled).sort((a, b) => b.month.localeCompare(a.month)),
  };
}
