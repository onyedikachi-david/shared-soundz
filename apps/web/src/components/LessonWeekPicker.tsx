import { useId, useState } from "react";
import {
  DAY_NAMES,
  DAY_PARTS,
  formatHour,
  LESSON_DAYS,
  pressSlot,
  type LessonSlots,
} from "@/lib/schedule.ts";

const COUNT_WORDS = ["", "one", "two", "three", "four", "five"];

export function LessonWeekPicker({
  slots,
  onChange,
  perWeek,
  minutes,
  open,
}: {
  slots: LessonSlots;
  onChange: (next: LessonSlots) => void;
  perWeek: number;
  minutes: number;
  /** Limits the choice to these "day-hour" slots. Everything is free without it. */
  open?: Set<string>;
}) {
  const helpId = useId();
  const [part, setPart] = useState<string>(
    () => DAY_PARTS.find((p) => (p.hours as readonly number[]).includes(slots.hour ?? 18))!.id,
  );
  const hours = DAY_PARTS.find((p) => p.id === part)!.hours;

  return (
    <div className="week-picker">
      <div className="week-head">
        <p id={helpId}>
          Choose {COUNT_WORDS[perWeek] ?? perWeek} {perWeek === 1 ? "day" : "days"} a week. All
          lessons share one start time.
        </p>
        <div className="week-parts" role="group" aria-label="Time of day">
          {DAY_PARTS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === part}
              onClick={() => setPart(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="week" role="group" aria-labelledby={helpId}>
        <span />
        {LESSON_DAYS.map((d) => (
          <b key={d}>{DAY_NAMES[d]!.slice(0, 3)}</b>
        ))}
        {hours.map((h) => [
          <i key={h}>{formatHour(h)}</i>,
          ...LESSON_DAYS.map((d) => {
            const chosen = slots.hour === h && slots.days.includes(d);
            const taken = open !== undefined && !open.has(`${d}-${h}`);
            return (
              <button
                key={`${d}-${h}`}
                type="button"
                className="slot"
                aria-pressed={chosen}
                disabled={taken && !chosen}
                aria-label={`${DAY_NAMES[d]} ${formatHour(h)}${taken ? ", not available" : ""}`}
                onClick={() => onChange(pressSlot(slots, d, h, perWeek))}
              >
                {chosen ? `${minutes} min` : ""}
              </button>
            );
          }),
        ])}
      </div>
    </div>
  );
}
