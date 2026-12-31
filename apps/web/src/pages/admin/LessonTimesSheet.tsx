import { useState } from "react";
import { toast } from "sonner";
import { LessonWeekPicker } from "@/components/LessonWeekPicker.tsx";
import { Select } from "@/components/Select.tsx";
import { SlideOverSheet } from "@/components/StudioPrimitives.tsx";
import { apiFetch } from "@/lib/api.ts";
import {
  formatDays,
  formatStartTime,
  scheduleOf,
  slotsFromText,
  timeInLagos,
  type LessonSlots,
} from "@/lib/schedule.ts";
import type { AdminProgrammeDto, AdminRegistrationDto, AdminTeacherDto } from "./AdminShared.tsx";

type Choice = "requested" | "proposed" | "other";

/** Agrees one student's lesson times: approve what they asked for, or suggest something else. */
export function LessonTimesSheet({
  registration: reg,
  programme,
  teachers,
  onClose,
  onChanged,
}: {
  registration: AdminRegistrationDto;
  programme: AdminProgrammeDto | undefined;
  teachers: AdminTeacherDto[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [choice, setChoice] = useState<Choice>(
    reg.scheduleStatus === "proposed" ? "proposed" : "requested",
  );
  const [teacherId, setTeacherId] = useState(reg.assignedTeacherId ?? "");
  const [slots, setSlots] = useState<LessonSlots>({ days: [], hour: null });
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const pace = scheduleOf(programme ?? { duration: "", lessonFrequency: "" });
  const asked = { days: reg.preferredDays, time: reg.preferredTime };
  const suggested = { days: reg.proposedDays, time: reg.proposedTime };
  const lagosNote = (s: LessonSlots) => {
    const lagos = timeInLagos(s, reg.timezone);
    return lagos ? `${lagos} in Lagos` : "";
  };

  const options: Array<{ id: Choice; label: string; detail: string }> = [
    ...(reg.scheduleStatus === "proposed"
      ? [
          {
            id: "proposed" as const,
            label: "Approve your suggestion",
            detail: `${suggested.days} at ${suggested.time}. Only if the student has told you they agree.`,
          },
        ]
      : []),
    {
      id: "requested",
      label: "Approve the times they asked for",
      detail: `${asked.days} at ${asked.time}`,
    },
    { id: "other", label: "Suggest other times", detail: "The student accepts them or picks again." },
  ];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherId) {
      toast.error("Choose a teacher first.");
      return;
    }
    if (choice === "other" && (slots.hour === null || slots.days.length !== pace.sessionsPerWeek)) {
      toast.error(`Choose ${pace.sessionsPerWeek} lesson days on the timetable.`);
      return;
    }
    const times =
      choice === "other"
        ? { days: formatDays(slots.days), time: formatStartTime(slots.hour!) }
        : choice === "proposed"
          ? suggested
          : asked;
    setSaving(true);
    try {
      const res = await apiFetch<{ emailed: boolean }>(
        `/api/admin/registrations/${reg.id}/lesson-times`,
        {
          method: "POST",
          body: JSON.stringify({
            action: choice === "other" ? "propose" : "approve",
            teacherId,
            ...times,
            note: choice === "other" ? note : "",
          }),
        },
      );
      const done = choice === "other" ? "Suggestion saved." : "Times approved and lessons booked.";
      if (res.emailed) toast.success(`${done} ${reg.fullName} has been emailed.`);
      else toast.warning(`${done} The email was not sent, so let ${reg.fullName} know yourself.`);
      onChanged();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the lesson times.");
      onChanged();
    } finally {
      setSaving(false);
    }
  };

  return (
    <SlideOverSheet
      open
      onClose={onClose}
      eyebrow="Lesson times"
      title={reg.fullName}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary !min-h-10 !py-2">
            Cancel
          </button>
          <button
            type="submit"
            form="lesson-times-form"
            disabled={saving}
            className="btn-primary !min-h-10 !py-2"
          >
            {saving ? "Saving…" : choice === "other" ? "Send suggestion" : "Approve times"}
          </button>
        </>
      }
    >
      <form id="lesson-times-form" onSubmit={(e) => void submit(e)} className="space-y-7">
        <div className="rounded-[14px] bg-[var(--sugar)] px-5 py-4 space-y-1">
          <p className="text-[15px]">Asked for</p>
          <p className="text-[20px] font-bold leading-snug">
            {asked.days} at {asked.time}
          </p>
          <p className="text-[15px]">
            {[reg.timezone, lagosNote(slotsFromText(asked.days, asked.time))]
              .filter(Boolean)
              .join(", ")}
          </p>
        </div>

        <div className="space-y-2">
          <span className="block text-[15px] font-medium">Teacher</span>
          <Select
            ariaLabel="Teacher"
            value={teacherId}
            onChange={setTeacherId}
            options={[
              { value: "", label: "Choose a teacher" },
              ...teachers
                .filter((t) => t.active)
                .map((t) => ({
                  value: t.id,
                  label: `${t.fullName}, ${t.instrumentSpecialisation}`,
                })),
            ]}
          />
          <p className="text-[15px] text-[var(--ink-muted)]">
            We stop you if they already teach another student then.
          </p>
        </div>

        <div role="radiogroup" aria-label="What to do" className="grid gap-3">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={choice === o.id}
              onClick={() => setChoice(o.id)}
              className="pick pick--tall"
            >
              <span>{o.label}</span>
              <span className="text-[15px] font-medium leading-snug">{o.detail}</span>
            </button>
          ))}
        </div>

        {choice === "other" && (
          <>
            <div className="space-y-3">
              <LessonWeekPicker
                slots={slots}
                onChange={setSlots}
                perWeek={pace.sessionsPerWeek}
                minutes={pace.allottedMinutes}
              />
              <p className="text-[15px]">
                These are the student's own times ({reg.timezone}).{" "}
                {lagosNote(slots) && <strong>That is {lagosNote(slots)}.</strong>}
              </p>
            </div>
            <label className="block space-y-1.5 text-[15px] font-medium">
              Message to the student (optional)
              <textarea
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="conservatory-input"
              />
            </label>
          </>
        )}
      </form>
    </SlideOverSheet>
  );
}
