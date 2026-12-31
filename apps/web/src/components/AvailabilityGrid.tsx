import { useState } from "react";
import { DAY_NAMES, DAY_PARTS, formatHour, LESSON_DAYS } from "@/lib/schedule.ts";

/** The weekly hours a teacher offers. Pressing an hour's name switches it for the whole week. */
export function AvailabilityGrid({
  slots,
  onChange,
}: {
  slots: string[];
  onChange: (next: string[]) => void;
}) {
  const [part, setPart] = useState<string>("evening");
  const chosen = new Set(slots);
  const hours = DAY_PARTS.find((p) => p.id === part)!.hours;

  const toggle = (cells: string[]) => {
    const next = new Set(chosen);
    const all = cells.every((c) => next.has(c));
    for (const c of cells) {
      if (all) next.delete(c);
      else next.add(c);
    }
    onChange([...next]);
  };

  return (
    <div>
      <div className="week-head">
        <p>Press every hour you can teach. Press an hour’s name for the whole week.</p>
        <div className="week-parts" role="group" aria-label="Time of day">
          {DAY_PARTS.map((p) => {
            const count = slots.filter((s) =>
              (p.hours as readonly number[]).includes(Number(s.split("-")[1])),
            ).length;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === part}
                onClick={() => setPart(p.id)}
              >
                {p.label}
                {count > 0 && ` (${count})`}
              </button>
            );
          })}
        </div>
      </div>
      <div className="week" role="group" aria-label="Hours you can teach">
        <span />
        {LESSON_DAYS.map((d) => (
          <b key={d}>{DAY_NAMES[d]!.slice(0, 3)}</b>
        ))}
        {hours.map((h) => [
          <button
            key={h}
            type="button"
            className="week-hour"
            aria-label={`Every day at ${formatHour(h)}`}
            onClick={() => toggle(LESSON_DAYS.map((d) => `${d}-${h}`))}
          >
            {formatHour(h)}
          </button>,
          ...LESSON_DAYS.map((d) => {
            const cell = `${d}-${h}`;
            return (
              <button
                key={cell}
                type="button"
                className="slot"
                aria-pressed={chosen.has(cell)}
                aria-label={`${DAY_NAMES[d]} ${formatHour(h)}`}
                onClick={() => toggle([cell])}
              />
            );
          }),
        ])}
      </div>
    </div>
  );
}
