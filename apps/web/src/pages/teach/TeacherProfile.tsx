import { useMemo, useState, type ReactNode } from "react";
import { AvailabilityGrid } from "@/components/AvailabilityGrid.tsx";
import { Select } from "@/components/Select.tsx";
import { Face } from "@/components/TeacherParts.tsx";
import { timezoneOptions } from "@/lib/schedule.ts";
import { useTeacherAction, type TeacherMe } from "./shared.ts";

export function TeacherTimes({ me, onChanged }: { me: TeacherMe; onChanged: () => Promise<unknown> }) {
  const [busy, run] = useTeacherAction(onChanged);
  const [slots, setSlots] = useState(me.profile.availability);
  const [timezone, setTimezone] = useState(me.profile.timezone);
  const zones = useMemo(() => timezoneOptions(timezone), [timezone]);
  const changed =
    timezone !== me.profile.timezone ||
    [...slots].sort().join() !== [...me.profile.availability].sort().join();

  return (
    <section className="space-y-6 max-w-[60rem]">
      <h2 className="h-block">When can you teach?</h2>
      <AvailabilityGrid slots={slots} onChange={setSlots} />
      <div className="max-w-sm space-y-1.5">
        <span className="block font-medium">Your time zone</span>
        <Select
          ariaLabel="Your time zone"
          value={timezone}
          onChange={setTimezone}
          options={zones}
          searchable
          searchPlaceholder="Search time zones…"
        />
      </div>
      <div className="flex flex-wrap items-center gap-5">
        <button
          type="button"
          disabled={busy || !changed}
          onClick={() => void run("PUT", "/availability", { timezone, slots }, "Your times are saved.")}
          className="btn-primary"
        >
          {busy ? "Saving…" : changed ? "Save times" : "Saved"}
        </button>
        <p className="text-[16px] max-w-[44ch]">
          Lessons already booked stay where they are. Booked times are hidden from other families.
        </p>
      </div>
    </section>
  );
}

export function TeacherProfile({ me, onChanged }: { me: TeacherMe; onChanged: () => Promise<unknown> }) {
  const [busy, run] = useTeacherAction(onChanged);
  const { profile } = me;
  const [form, setForm] = useState({
    fullName: profile.fullName,
    phone: profile.phone,
    country: profile.country,
    instruments: profile.instruments,
    qualifications: profile.qualifications,
    biography: profile.biography,
    portfolioUrl: profile.portfolioUrl,
    meetingUrl: profile.meetingUrl,
  });
  const set = (key: Exclude<keyof typeof form, "instruments">) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const upload = (file: File | undefined) => {
    if (!file) return;
    const body = new FormData();
    body.append("image", file);
    void run("POST", "/photo", body, "Photo saved.");
  };

  return (
    <form
      className="space-y-10 min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        void run("PUT", "/profile", form, "Profile saved.");
      }}
    >
      <section className="space-y-6">
        <h2 className="h-block">What families see</h2>
        <div className="flex flex-wrap items-center gap-6">
          <Face name={form.fullName} url={profile.photoUrl} large />
          <div className="space-y-2">
            <label className="btn-secondary focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--accent)]">
              {profile.photoUrl ? "Change photo" : "Add a photo"}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                disabled={busy}
                className="sr-only"
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </label>
            <p className="text-[15px]">A clear photo of your face, up to 4 MB.</p>
          </div>
        </div>
        <Row label="Full name">
          <input required minLength={2} maxLength={120} value={form.fullName} onChange={set("fullName")} className="conservatory-input" />
        </Row>
        <fieldset className="space-y-2">
          <legend className="font-medium mb-2">What do you teach?</legend>
          <div className="flex flex-wrap gap-3">
            {me.courseInstruments.map((i) => {
              const on = form.instruments.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      instruments: on ? f.instruments.filter((x) => x !== i) : [...f.instruments, i],
                    }))
                  }
                  className="pick capitalize"
                >
                  {i}
                </button>
              );
            })}
          </div>
        </fieldset>
        <Row label="Qualifications">
          <input required minLength={2} maxLength={200} value={form.qualifications} onChange={set("qualifications")} placeholder="BA Music, ABRSM Grade 8" className="conservatory-input" />
        </Row>
        <Row label="About you" help={`${form.biography.trim().length} of at least 40 letters`} hide={form.biography.trim().length >= 40}>
          <textarea required minLength={40} maxLength={1200} rows={5} value={form.biography} onChange={set("biography")} className="conservatory-input" />
        </Row>
        <Row label="Portfolio link (optional)" help="A video of you playing or teaching works best.">
          <input type="url" maxLength={400} pattern="https://.*" title="Starts with https://" value={form.portfolioUrl} onChange={set("portfolioUrl")} placeholder="https://" className="conservatory-input" />
        </Row>
      </section>

      <section className="space-y-6">
        <h2 className="h-block">For the school and your students</h2>
        <Row label="Your lesson link (optional)" help="Your own Zoom or Google Meet room. We add it to every lesson.">
          <input type="url" maxLength={400} pattern="https://.*" title="Starts with https://" value={form.meetingUrl} onChange={set("meetingUrl")} placeholder="https://" className="conservatory-input" />
        </Row>
        <div className="grid gap-6 sm:grid-cols-2">
          <Row label="Phone">
            <input required type="tel" minLength={6} maxLength={40} value={form.phone} onChange={set("phone")} className="conservatory-input" />
          </Row>
          <Row label="Country">
            <input required minLength={2} maxLength={80} autoComplete="country-name" value={form.country} onChange={set("country")} className="conservatory-input" />
          </Row>
        </div>
      </section>

      <button type="submit" disabled={busy || form.instruments.length === 0} className="btn-primary">
        {busy ? "Saving…" : "Save profile"}
      </button>
    </form>
  );
}

function Row({ label, help, hide, children }: { label: string; help?: string; hide?: boolean; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block font-medium">{label}</span>
      {children}
      {help && !hide && <span className="block text-[15px] text-[var(--ink-muted)]">{help}</span>}
    </label>
  );
}
