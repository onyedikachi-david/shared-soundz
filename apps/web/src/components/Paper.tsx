import type { ReactNode } from "react";
import { ConservatoryImage } from "./StudioPrimitives.tsx";

export type Tone = "pear" | "coral" | "sugar" | "blue" | "ink" | "card";

/** The coloured, torn opening every page shares. */
export function PageHero({
  tone,
  title,
  lead,
  actions,
  aside,
  compact,
}: {
  tone: Tone;
  title: ReactNode;
  lead?: ReactNode;
  actions?: ReactNode;
  aside?: ReactNode;
  compact?: boolean;
}) {
  return (
    <section
      className={`phero tone-${tone} ${aside ? "phero--split" : ""} ${compact ? "phero--compact" : ""}`}
    >
      <div className="wrap-page phero-in">
        <div className="min-w-0">
          <h1>{title}</h1>
          {lead && <p className="lead">{lead}</p>}
          {actions && <div className="phero-acts">{actions}</div>}
        </div>
        {aside}
      </div>
    </section>
  );
}

/** A torn photograph on two coloured paper mats. */
export function Collage({
  src,
  alt,
  mats = ["accent", "coral"],
  position,
}: {
  src: string;
  alt: string;
  mats?: [string, string];
  position?: string;
}) {
  return (
    <div
      className="collage-p"
      style={{ "--mat-1": `var(--${mats[0]})`, "--mat-2": `var(--${mats[1]})` } as React.CSSProperties}
    >
      <i />
      <i />
      <figure className="torn">
        <ConservatoryImage
          src={src}
          alt={alt}
          loading="eager"
          width={1344}
          height={756}
          style={{ objectPosition: position }}
        />
      </figure>
    </div>
  );
}

export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="card p-6 flex flex-wrap items-center justify-between gap-4" role="alert">
      <p className="text-[17px]">We couldn’t load {what} just now.</p>
      <button type="button" onClick={onRetry} className="btn-secondary">
        Try again
      </button>
    </div>
  );
}
