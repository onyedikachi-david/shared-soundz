import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LessonMoveForm } from "@/components/LessonMoveForm.tsx";
import { SlideOverSheet } from "@/components/StudioPrimitives.tsx";
import { apiFetch } from "@/lib/api.ts";
import { formatInstant, isTimezone, SCHOOL_TIMEZONE } from "@/lib/schedule.ts";
import { QueryStateGuard, type AdminRegistrationDto } from "./AdminShared.tsx";

interface LessonDto {
  id: string;
  sessionNumber: number;
  topic: string;
  scheduledStart: string;
  originalStart: string;
  requestedStart: string;
  moveNote: string;
  studentMarkedDone: boolean;
}

/** One student's open lessons: answer their requests to move one, or move it for them. */
export function MoveLessonSheet({
  registration: reg,
  onClose,
  onChanged,
}: {
  registration: AdminRegistrationDto;
  onClose: () => void;
  onChanged: () => void;
}) {
  const qc = useQueryClient();
  const queryKey = ["admin-lessons", reg.id];
  const lessonsQ = useQuery({
    queryKey,
    queryFn: () =>
      apiFetch<{ lessons: LessonDto[] }>(`/api/admin/registrations/${reg.id}/lessons`),
  });
  const [movingId, setMovingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const zone = isTimezone(reg.timezone) ? reg.timezone : SCHOOL_TIMEZONE;
  const open = (lessonsQ.data?.lessons ?? []).filter((l) => !l.studentMarkedDone);
  const lessons = [...open.filter((l) => l.requestedStart), ...open.filter((l) => !l.requestedStart)];

  const send = async (
    lesson: LessonDto,
    action: "move" | "accept" | "decline",
    start: string,
    note = "",
  ) => {
    setSaving(true);
    try {
      const res = await apiFetch<{ emailed: boolean }>(`/api/admin/sessions/${lesson.id}/move`, {
        method: "POST",
        body: JSON.stringify({ action, start, note }),
      });
      const done =
        action === "decline"
          ? `Lesson ${lesson.sessionNumber} stays where it was.`
          : `Lesson ${lesson.sessionNumber} moved.`;
      if (res.emailed) toast.success(`${done} ${reg.fullName} has been emailed.`);
      else toast.warning(`${done} The email was not sent, so let ${reg.fullName} know yourself.`);
      setMovingId(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not move the lesson.");
    } finally {
      await qc.invalidateQueries({ queryKey });
      onChanged();
      setSaving(false);
    }
  };

  // For students who forget, so that their teacher can be paid
  const markTaught = async (lesson: LessonDto) => {
    setSaving(true);
    try {
      await apiFetch(`/api/account/sessions/${lesson.id}/toggle`, {
        method: "PATCH",
        body: JSON.stringify({ completed: true }),
      });
      toast.success(`Lesson ${lesson.sessionNumber} is marked as done.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not mark the lesson.");
    } finally {
      await qc.invalidateQueries({ queryKey });
      onChanged();
      setSaving(false);
    }
  };

  return (
    <SlideOverSheet
      open
      onClose={onClose}
      eyebrow="Lessons"
      title={reg.fullName}
      subtitle={`Times are the student's own (${zone}).`}
    >
      <QueryStateGuard
        isLoading={lessonsQ.isLoading}
        isError={lessonsQ.isError}
        onRetry={() => void lessonsQ.refetch()}
        label="lessons"
      >
        {lessons.length === 0 ? (
          <p className="text-[16px]">Every lesson in this term is done.</p>
        ) : (
          <ul className="space-y-3">
            {lessons.map((l) => (
              <li
                key={l.id}
                className={`rounded-[14px] px-5 py-4 space-y-3 ${l.requestedStart ? "bg-[var(--pear)]" : "bg-[var(--surface)]"}`}
              >
                <div className="space-y-1">
                  <p className="text-[17px] font-semibold">
                    Lesson {l.sessionNumber}: {formatInstant(l.scheduledStart, zone)}
                  </p>
                  {l.originalStart && (
                    <p className="text-[15px]">Moved from {formatInstant(l.originalStart, zone)}</p>
                  )}
                </div>
                {l.requestedStart && (
                  <>
                    <div className="space-y-1 text-[16px]">
                      <p>
                        Asks to move to <strong>{formatInstant(l.requestedStart, zone)}</strong>
                        {zone !== SCHOOL_TIMEZONE &&
                          `, ${formatInstant(l.requestedStart, SCHOOL_TIMEZONE)} in Lagos`}
                        .
                      </p>
                      {l.moveNote && <p>“{l.moveNote}”</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void send(l, "accept", l.requestedStart)}
                        className="btn-primary !min-h-10 !py-1.5"
                      >
                        Approve move
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void send(l, "decline", l.requestedStart)}
                        className="textlink"
                      >
                        Decline
                      </button>
                    </div>
                  </>
                )}
                {movingId === l.id ? (
                  <LessonMoveForm
                    timeZone={zone}
                    showLagos
                    noteLabel="Message to the student (optional)"
                    submitLabel="Move lesson"
                    saving={saving}
                    onSubmit={(start, note) => void send(l, "move", start, note)}
                    onCancel={() => setMovingId(null)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-5">
                    {Date.parse(l.scheduledStart) < Date.now() && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void markTaught(l)}
                        className="textlink"
                      >
                        Mark as done
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMovingId(l.id)}
                      aria-label={`Move lesson ${l.sessionNumber}`}
                      className="textlink"
                    >
                      {l.requestedStart ? "Pick another time" : "Move"}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryStateGuard>
    </SlideOverSheet>
  );
}
