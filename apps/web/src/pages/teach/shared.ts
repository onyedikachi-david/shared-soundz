import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api.ts";
import type { StatementDto } from "@/lib/teaching.ts";

export interface TeacherLessonDto {
  id: string;
  registrationId: string;
  number: number;
  topic: string;
  start: string;
  end: string;
  meetUrl: string;
  done: boolean;
  remindedAt: string | null;
  student: string;
  instrument: string;
  tier: string;
  experience: string;
  notes: string;
}

export interface TeacherMe {
  profile: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    country: string;
    instruments: string[];
    qualifications: string;
    biography: string;
    photoUrl: string;
    portfolioUrl: string;
    meetingUrl: string;
    timezone: string;
    availability: string[];
    active: boolean;
    reviewStatus: "draft" | "submitted" | "approved";
    bankName: string;
    bankCode: string;
    accountNumber: string;
    accountName: string;
  };
  missing: string[];
  courseInstruments: string[];
  rating: { rating: number; reviews: number } | null;
  platformPercent: number;
  lessons: TeacherLessonDto[];
  notices: Array<{ id: string; message: string; readAt: string | null; createdAt: string }>;
  statements: StatementDto[];
}

/** Runs one change on the teacher's own records, then reloads the dashboard. */
export function useTeacherAction(onChanged: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const run = async (method: string, path: string, body: unknown, done: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/teacher${path}`, {
        method,
        body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      });
      if (done) toast.success(done);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That did not work. Please try again.");
      return false;
    } finally {
      await onChanged();
      setBusy(false);
    }
  };
  return [busy, run] as const;
}
