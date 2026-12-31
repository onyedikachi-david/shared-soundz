import { useState } from "react";
import { Select } from "@/components/Select.tsx";
import { formatInstant, SCHOOL_TIMEZONE, wallTimeToInstant } from "@/lib/schedule.ts";

const START_TIMES = Array.from({ length: 34 }, (_, i) => 6 * 60 + i * 30).map((m) => {
  const h = Math.floor(m / 60);
  const mm = String(m % 60).padStart(2, "0");
  return {
    value: `${String(h).padStart(2, "0")}:${mm}`,
    label: `${h % 12 || 12}:${mm} ${h < 12 ? "am" : "pm"}`,
  };
});

/** Today's date in a time zone, as the yyyy-mm-dd a date input uses. */
const todayIn = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format();

/** Picks one new day and start time, read in the student's own time zone. */
export function LessonMoveForm({
  timeZone,
  noteLabel,
  submitLabel,
  saving,
  showLagos = false,
  onSubmit,
  onCancel,
}: {
  timeZone: string;
  noteLabel: string;
  submitLabel: string;
  saving: boolean;
  showLagos?: boolean;
  onSubmit: (startIso: string, note: string) => void;
  onCancel: () => void;
}) {
  const [date, setDate] = useState("");
  const [time, setTime] = useState("18:00");
  const [note, setNote] = useState("");
  const start = date ? wallTimeToInstant(date, time, timeZone) : "";

  return (
    <form
      className="space-y-4 max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        if (start) onSubmit(start, note);
      }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1.5 text-[15px] font-medium">
          New day
          <input
            type="date"
            required
            min={todayIn(timeZone)}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="conservatory-input"
          />
        </label>
        <div className="space-y-1.5 text-[15px] font-medium">
          <span className="block">Start time</span>
          <Select ariaLabel="Start time" value={time} onChange={setTime} options={START_TIMES} />
        </div>
      </div>
      <p className="text-[15px]">
        In {timeZone} time.
        {showLagos && start && timeZone !== SCHOOL_TIMEZONE && (
          <strong> That is {formatInstant(start, SCHOOL_TIMEZONE)} in Lagos.</strong>
        )}
      </p>
      <label className="block space-y-1.5 text-[15px] font-medium">
        {noteLabel}
        <input
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="conservatory-input"
        />
      </label>
      <div className="flex flex-wrap items-center gap-5">
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? "Sending…" : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="textlink">
          Cancel
        </button>
      </div>
    </form>
  );
}
