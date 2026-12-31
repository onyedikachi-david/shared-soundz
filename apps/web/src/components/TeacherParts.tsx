import { Star } from "lucide-react";

export function Face({ name, url, large }: { name: string; url: string; large?: boolean }) {
  const size = large ? "face face--lg" : "face";
  if (url) return <img src={url} alt="" className={size} loading="lazy" />;
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join("");
  return (
    <span aria-hidden="true" className={`${size} face--none`}>
      {initials}
    </span>
  );
}

export function Rating({ rating, reviews }: { rating: number | null; reviews: number }) {
  if (rating === null) return <span className="text-[15px]">No ratings yet</span>;
  return (
    <span className="rating">
      <Star aria-hidden="true" />
      {rating} from {reviews} {reviews === 1 ? "rating" : "ratings"}
    </span>
  );
}

export function StarPicker({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div role="radiogroup" aria-label="Rating" className="stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
          data-on={n <= value}
          onClick={() => onChange(n)}
        >
          <Star aria-hidden="true" strokeWidth={1.75} />
        </button>
      ))}
    </div>
  );
}
