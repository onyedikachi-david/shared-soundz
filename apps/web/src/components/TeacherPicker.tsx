import { Face, Rating } from "@/components/TeacherParts.tsx";
import type { FacultyDto, TeacherOptionDto } from "@/lib/api.ts";
import { DAY_NAMES, formatHour, isFreeAt, LESSON_DAYS, type LessonSlots } from "@/lib/schedule.ts";

export type TeacherChoice = Omit<FacultyDto, "reviews"> &
  TeacherOptionDto & { reviewCount: number };

/** Everyone who teaches the course. Those free at the chosen times come first. */
export function TeacherPicker({
  teachers,
  slots,
  ready,
  chosenId,
  onChoose,
}: {
  teachers: TeacherChoice[];
  slots: LessonSlots;
  /** All the lesson days are picked, so a teacher can be judged free or not. */
  ready: boolean;
  chosenId: string;
  onChoose: (id: string) => void;
}) {
  const free = (t: TeacherChoice) => !ready || isFreeAt(t.open, slots);
  const sorted = [...teachers].sort(
    (a, b) => Number(free(b)) - Number(free(a)) || (b.rating ?? 0) - (a.rating ?? 0),
  );
  return (
    <ul className="grid gap-5 xl:grid-cols-2 items-start">
      {sorted.map((t) => {
        const chosen = t.id === chosenId;
        const isFree = free(t);
        const review = t.reviews[0];
        const days = LESSON_DAYS.filter((d) => t.open.some((s) => s.startsWith(`${d}-`)));
        return (
          <li key={t.id} className="tcard" data-chosen={chosen} data-free={isFree || chosen}>
            <div className="flex items-start gap-4">
              <Face name={t.fullName} url={t.photoUrl} />
              <div className="min-w-0 space-y-1">
                <h3 className="text-[22px] font-bold leading-tight">{t.fullName}</h3>
                <p className="text-[16px]">
                  <span className="capitalize">{t.instruments.join(", ")}</span>, {t.country}
                </p>
                <Rating rating={t.rating} reviews={t.reviewCount} />
              </div>
            </div>
            <div className="space-y-2 text-[16px] leading-snug">
              <p className="font-semibold">{t.qualifications}</p>
              <p className="line-clamp-3">{t.biography}</p>
              {review && (
                <p>
                  “{review.comment}” {review.name}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button
                type="button"
                aria-pressed={chosen}
                disabled={t.open.length === 0}
                onClick={() => onChoose(chosen ? "" : t.id)}
                className={chosen || !isFree ? "btn-secondary" : "btn-primary"}
              >
                {t.open.length === 0
                  ? "Fully booked"
                  : chosen
                    ? "Chosen"
                    : isFree
                      ? `Choose ${t.fullName.split(" ")[0]}`
                      : "See their times"}
              </button>
              {t.portfolioUrl && (
                <a href={t.portfolioUrl} target="_blank" rel="noreferrer" className="textlink">
                  Portfolio
                </a>
              )}
              {!isFree && !chosen && t.open.length > 0 && slots.hour !== null && (
                <p className="text-[15px] w-full">
                  Not free at {formatHour(slots.hour)} on the days you picked. Teaches{" "}
                  {days.map((d) => DAY_NAMES[d]!.slice(0, 3)).join(", ")}.
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
