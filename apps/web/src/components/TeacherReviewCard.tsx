import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Face, StarPicker } from "@/components/TeacherParts.tsx";
import { apiFetch } from "@/lib/api.ts";

/** The student's teacher, with a rating to give once a lesson has happened. */
export function TeacherReviewCard({
  registrationId,
  teacher,
  review,
  canReview,
}: {
  registrationId: string;
  teacher: { fullName: string; qualifications: string; country: string; photoUrl: string };
  review: { rating: number; comment: string } | null;
  canReview: boolean;
}) {
  const qc = useQueryClient();
  const [rating, setRating] = useState(review?.rating ?? 0);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const changed = rating !== (review?.rating ?? 0) || comment.trim() !== (review?.comment ?? "");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/account/registrations/${registrationId}/review`, {
        method: "PUT",
        body: JSON.stringify({ rating, comment }),
      });
      await qc.invalidateQueries({ queryKey: ["account-overview"] });
      toast.success("Thank you. Your rating is saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save your rating.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="card p-5 space-y-4">
      <h2 className="font-editorial text-[24px] leading-none">Your teacher</h2>
      <div className="flex items-start gap-4">
        <Face name={teacher.fullName} url={teacher.photoUrl} />
        <div className="min-w-0 space-y-1 text-[15.5px]">
          <p className="text-[19px] font-semibold leading-tight">{teacher.fullName}</p>
          <p>{teacher.qualifications}</p>
          <p>{teacher.country}</p>
        </div>
      </div>
      {canReview && (
        <form onSubmit={(e) => void save(e)} className="space-y-3 border-t border-[var(--line)] pt-4">
          <p className="font-semibold">{review ? "Your rating" : "How are the lessons going?"}</p>
          <StarPicker value={rating} onChange={setRating} />
          {rating > 0 && (
            <label className="block space-y-1.5">
              <span className="block text-[15px]">
                Comment (optional). Other families see it with your first name.
              </span>
              <textarea
                rows={2}
                maxLength={600}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                className="conservatory-input"
              />
            </label>
          )}
          {rating > 0 && changed && (
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Saving…" : "Save rating"}
            </button>
          )}
        </form>
      )}
    </section>
  );
}
