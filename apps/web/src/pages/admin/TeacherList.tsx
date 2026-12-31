import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDeleteButton } from "@/components/StudioPrimitives.tsx";
import { Face, Rating } from "@/components/TeacherParts.tsx";
import { apiFetch } from "@/lib/api.ts";
import { StatusPill, type AdminTeacherDto } from "./AdminShared.tsx";

const state = (t: AdminTeacherDto) =>
  t.reviewStatus === "submitted"
    ? "to approve"
    : t.reviewStatus === "draft"
      ? "unfinished"
      : !t.active
        ? "off"
        : t.bookable
          ? "active"
          : "no times yet";

const ORDER = ["to approve", "active", "no times yet", "off", "unfinished"];

export function TeacherList({
  teachers,
  onChanged,
}: {
  teachers: AdminTeacherDto[];
  onChanged: () => void;
}) {
  if (teachers.length === 0) {
    return (
      <p className="card p-10 text-[16px]">
        No teachers yet. They can create an account from your Careers page.
      </p>
    );
  }
  const sorted = [...teachers].sort((a, b) => ORDER.indexOf(state(a)) - ORDER.indexOf(state(b)));
  return (
    <ul className="card divide-y divide-[var(--line)]">
      {sorted.map((t) => (
        <TeacherRow key={t.id} teacher={t} onChanged={onChanged} />
      ))}
    </ul>
  );
}

function TeacherRow({ teacher: t, onChanged }: { teacher: AdminTeacherDto; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const send = async (method: "PATCH" | "DELETE", body: object | undefined, done: string) => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/teachers/${t.id}`, {
        method,
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      toast.success(done);
      setNote(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the change.");
    } finally {
      onChanged();
      setBusy(false);
    }
  };

  return (
    <li className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4 min-w-0">
          <Face name={t.fullName} url={t.photoUrl} />
          <div className="min-w-0 space-y-1 text-[15.5px]">
            <p className="flex flex-wrap items-center gap-3">
              <span className="text-[18px] font-semibold">{t.fullName}</span>
              <StatusPill value={state(t)} />
            </p>
            <p className="break-words">
              {t.instrumentSpecialisation || "No instrument yet"}
              {t.country && `, ${t.country}`}
            </p>
            <p className="break-all">
              {t.email}
              {t.emailConfirmed === false && " (not confirmed)"}
            </p>
            {t.phone && <p>{t.phone}</p>}
            <p>
              {t.students} {t.students === 1 ? "student" : "students"}.{" "}
              <Rating rating={t.rating} reviews={t.reviews} />
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {t.reviewStatus === "submitted" && (
            <>
              <button
                type="button"
                disabled={busy}
                className="btn-primary"
                onClick={() =>
                  void send("PATCH", { reviewStatus: "approved" }, `${t.fullName} can now be booked.`)
                }
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                className="btn-secondary"
                onClick={() => setNote("")}
              >
                Ask for changes
              </button>
            </>
          )}
          {t.reviewStatus === "approved" && (
            <button
              type="button"
              disabled={busy}
              className="btn-secondary"
              onClick={() =>
                void send(
                  "PATCH",
                  { active: !t.active },
                  t.active ? `${t.fullName} is hidden from families.` : `${t.fullName} is back on.`,
                )
              }
            >
              {t.active ? "Switch off" : "Switch on"}
            </button>
          )}
          {t.students === 0 && (
            <ConfirmDeleteButton
              onConfirm={() => send("DELETE", undefined, "Teacher deleted.")}
              ariaLabel={`Delete ${t.fullName}`}
            />
          )}
        </div>
      </div>

      {note !== null && (
        <form
          className="space-y-3 max-w-xl"
          onSubmit={(e) => {
            e.preventDefault();
            void send("PATCH", { reviewStatus: "draft", note }, `Sent back to ${t.fullName}.`);
          }}
        >
          <label className="block space-y-1.5">
            <span className="block font-medium">What should {t.fullName} change?</span>
            <textarea
              required
              autoFocus
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="conservatory-input"
            />
          </label>
          <div className="flex items-center gap-5">
            <button type="submit" disabled={busy} className="btn-primary">
              Send back
            </button>
            <button type="button" className="textlink" onClick={() => setNote(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {t.missing.length > 0 && (
        <p className="text-[15px]">
          {t.emailConfirmed === null &&
            "Has no account yet. Ask them to create a teacher account with this email address. "}
          Missing from the profile: {t.missing.join(", ")}.
        </p>
      )}
      {(t.biography || t.qualifications) && (
        <details className="fold" open={t.reviewStatus === "submitted"}>
          <summary className="text-[16px] font-semibold">Profile</summary>
          <div className="space-y-2 pb-2 text-[16px] max-w-[70ch]">
            <p className="font-semibold">{t.qualifications}</p>
            <p className="whitespace-pre-line">{t.biography}</p>
            {t.portfolioUrl && (
              <a href={t.portfolioUrl} target="_blank" rel="noreferrer" className="textlink">
                Portfolio
              </a>
            )}
          </div>
        </details>
      )}
    </li>
  );
}
