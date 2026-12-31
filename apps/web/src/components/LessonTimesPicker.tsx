import { useState } from "react";
import { LessonWeekPicker } from "@/components/LessonWeekPicker.tsx";
import type { LessonSlots } from "@/lib/schedule.ts";

/** Lets a student ask for different lesson times while theirs are not confirmed yet. */
export function LessonTimesPicker({
  initial,
  perWeek,
  minutes,
  timeZone,
  saving,
  onSubmit,
  onCancel,
}: {
  initial: LessonSlots;
  perWeek: number;
  minutes: number;
  timeZone: string;
  saving: boolean;
  onSubmit: (slots: LessonSlots) => void;
  onCancel: () => void;
}) {
  const [slots, setSlots] = useState(initial);
  const ready = slots.hour !== null && slots.days.length === perWeek;

  return (
    <section className="space-y-6">
      <h2 className="h-section">Choose other times</h2>
      <LessonWeekPicker slots={slots} onChange={setSlots} perWeek={perWeek} minutes={minutes} />
      <p className="text-[16px]">Times are in {timeZone} time.</p>
      <div className="flex flex-wrap items-center gap-5">
        <button
          type="button"
          disabled={!ready || saving}
          onClick={() => onSubmit(slots)}
          className="btn-primary"
        >
          {saving ? "Sending…" : "Ask for these times"}
        </button>
        <button type="button" onClick={onCancel} className="textlink">
          Cancel
        </button>
      </div>
    </section>
  );
}
