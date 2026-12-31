import { useState } from "react";
import { AppLink } from "@/components/StudioPrimitives.tsx";
import { formatInstant } from "@/lib/schedule.ts";
import { useTeacherAction, type TeacherLessonDto, type TeacherMe } from "./shared.ts";

const DAY_MS = 86_400_000;
const SHOWN = 6;

export function TeacherLessons({ me, onChanged }: { me: TeacherMe; onChanged: () => Promise<unknown> }) {
  const [busy, run] = useTeacherAction(onChanged);
  const [all, setAll] = useState(false);
  const now = Date.now();
  const zone = me.profile.timezone;
  const unread = me.notices.filter((n) => !n.readAt);
  const waiting = me.lessons.filter((l) => !l.done && Date.parse(l.end) < now);
  const coming = me.lessons.filter((l) => !l.done && Date.parse(l.end) >= now);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start">
      <div className="min-w-0 space-y-12">
        {waiting.length > 0 && (
          <section className="space-y-5">
            <div className="space-y-2">
              <h2 className="h-block">Waiting for your students to confirm</h2>
              <p className="text-[17px] max-w-[56ch]">
                You are paid for a month once every lesson in it is confirmed.
              </p>
            </div>
            <ul className="card divide-y divide-[var(--line)] px-5 sm:px-7">
              {waiting.map((l) => {
                const reminded = l.remindedAt !== null && Date.parse(l.remindedAt) > now - DAY_MS;
                return (
                  <li key={l.id} className="py-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-[18px] font-semibold">
                        {l.student}, lesson {l.number}
                      </p>
                      <p className="text-[16px]">{formatInstant(l.start, zone)}</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy || reminded}
                      onClick={() =>
                        void run("POST", `/lessons/${l.id}/remind`, undefined, `Reminder sent to ${l.student}.`)
                      }
                      className="btn-secondary"
                    >
                      {reminded ? "Reminded today" : "Send reminder"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <section className="space-y-5">
          <h2 className="h-block">Coming up</h2>
          {coming.length === 0 ? (
            <div className="space-y-4">
              <p className="text-[18px] max-w-[48ch]">
                New lessons show here as soon as a family books you.
              </p>
              {me.profile.availability.length === 0 && (
                <AppLink to="/teach?tab=times" className="btn-primary">
                  Choose your times
                </AppLink>
              )}
            </div>
          ) : (
            <>
              <ol className="card divide-y divide-[var(--line)] px-5 sm:px-7">
                {(all ? coming : coming.slice(0, SHOWN)).map((l, i) => (
                  <LessonRow key={l.id} lesson={l} zone={zone} next={i === 0} />
                ))}
              </ol>
              {coming.length > SHOWN && (
                <button type="button" className="textlink" onClick={() => setAll((v) => !v)}>
                  {all ? "Show fewer" : `Show all ${coming.length}`}
                </button>
              )}
            </>
          )}
        </section>
      </div>

      <section className="card p-6 space-y-4" aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[22px] font-bold">
            News{unread.length > 0 ? `, ${unread.length} new` : ""}
          </h2>
          {unread.length > 0 && (
            <button
              type="button"
              disabled={busy}
              className="textlink"
              onClick={() => void run("POST", "/notices/read", undefined, "")}
            >
              Mark as read
            </button>
          )}
        </div>
        {me.notices.length === 0 ? (
          <p className="text-[16px]">Bookings, moved lessons and payments show here.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {me.notices.map((n) => (
              <li key={n.id} className="py-4 space-y-1">
                <p className={`text-[16px] leading-snug ${n.readAt ? "" : "font-semibold"}`}>
                  {n.message}
                </p>
                <p className="text-[14px] text-[var(--ink-muted)]">{formatInstant(n.createdAt, zone)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function LessonRow({ lesson: l, zone, next }: { lesson: TeacherLessonDto; zone: string; next: boolean }) {
  const start = new Date(l.start);
  return (
    <li className="py-6 flex items-start gap-4 sm:gap-6">
      <div className={`paper datebit ${next ? "tone-coral" : "tone-sugar"}`}>
        <span>{start.toLocaleDateString("en-GB", { weekday: "short", timeZone: zone })}</span>
        <b>{start.toLocaleDateString("en-GB", { day: "numeric", timeZone: zone })}</b>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <h3 className="text-[19px] font-semibold leading-snug">{l.student}</h3>
        <p className="text-[16px]">{formatInstant(l.start, zone)}</p>
        <p className="text-[16px] text-[var(--ink-2)]">
          Lesson {l.number}, {l.tier} {l.instrument}: {l.topic}
        </p>
        {l.number === 1 && (
          <p className="text-[16px] whitespace-pre-line">
            {l.experience}
            {l.notes && `. ${l.notes}`}
          </p>
        )}
        {l.meetUrl ? (
          <a
            href={l.meetUrl}
            target="_blank"
            rel="noreferrer"
            className={next ? "btn-primary !mt-3" : "textlink"}
          >
            Open lesson room
          </a>
        ) : (
          next && (
            <AppLink to="/teach?tab=profile" className="textlink">
              Add your lesson link
            </AppLink>
          )
        )}
      </div>
    </li>
  );
}
