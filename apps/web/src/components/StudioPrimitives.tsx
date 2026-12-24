import {
  Component,
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ImgHTMLAttributes,
  type ReactNode,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertCircle, Check, Trash2, X } from "lucide-react";
import { useApp } from "@/lib/context.tsx";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

/**
 * Conservatory Brand Mark: Ebony frame with three tactile piano keys and an antique-brass centerpiece.
 */
export function BrandMark({
  inverted = false,
  size = 32,
}: {
  inverted?: boolean;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        width="36"
        height="36"
        rx="8"
        fill={inverted ? "var(--canvas)" : "var(--stage)"}
      />
      <rect
        x="8"
        y="9"
        width="4.5"
        height="18"
        rx="1.2"
        fill={inverted ? "var(--stage)" : "var(--canvas)"}
      />
      <rect
        x="15.75"
        y="9"
        width="4.5"
        height="13"
        rx="1.2"
        fill={inverted ? "var(--accent)" : "var(--champagne)"}
      />
      <rect
        x="23.5"
        y="9"
        width="4.5"
        height="18"
        rx="1.2"
        fill={inverted ? "var(--stage)" : "var(--canvas)"}
      />
    </svg>
  );
}

/**
 * Semantic internal SPA link (`<a href>`) preserving Cmd/Ctrl+click, middle-click,
 * open-in-new-tab, link previews, and screen-reader link lists.
 */
export function AppLink({
  to,
  onClick,
  children,
  ...rest
}: Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  to: string;
}) {
  const { navigate } = useApp();
  return (
    <a
      href={to}
      onClick={(e) => {
        onClick?.(e);
        if (
          e.defaultPrevented ||
          e.button !== 0 ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey ||
          e.altKey ||
          rest.target === "_blank"
        ) {
          return;
        }
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/**
 * Serves optimized WebP for local `/images/*.jpg` assets with automatic JPEG fallback,
 * lazy loading, and async decoding by default.
 */
export function ConservatoryImage({
  src,
  alt,
  loading = "lazy",
  decoding = "async",
  width,
  height,
  className,
  ...rest
}: ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string }) {
  const isLocalJpg = /^\/images\/[^?]+\.jpg$/i.test(src);
  const webpSrc = isLocalJpg ? src.replace(/\.jpg$/i, ".webp") : null;

  if (!webpSrc) {
    return (
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        width={width}
        height={height}
        className={className}
        {...rest}
      />
    );
  }

  return (
    <picture>
      <source srcSet={webpSrc} type="image/webp" />
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        width={width}
        height={height}
        className={className}
        {...rest}
      />
    </picture>
  );
}

/**
 * Clean opacity/scale icon swap (no non-composited CSS blur filters).
 */
export function IconSwap({
  swapKey,
  children,
}: {
  swapKey: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false} mode="popLayout">
      <motion.span
        key={swapKey}
        initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
        animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.9 }}
        transition={{ duration: 0.14, ease: EASE_OUT }}
        className="grid place-items-center"
      >
        {children}
      </motion.span>
    </AnimatePresence>
  );
}

/**
 * Accessible two-step inline delete confirmation (replaces motor-hostile hold-to-delete).
 * Works cleanly with mouse, touch, keyboard, switch control, and voice navigation.
 */
export function ConfirmDeleteButton({
  onConfirm,
  ariaLabel,
  label = "Delete",
}: {
  onConfirm: () => void | Promise<void>;
  ariaLabel: string;
  label?: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirming(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming]);

  if (confirming) {
    return (
      <span className="inline-flex items-center gap-1" role="group" aria-label={`Confirm ${ariaLabel}`}>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
              setConfirming(false);
            }
          }}
          className="inline-flex items-center gap-1 min-h-9 rounded-lg bg-[var(--status-danger)] px-2.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#8c231a] disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Check className="h-3.5 w-3.5" strokeWidth={2} />
          {busy ? "Deleting…" : "Confirm"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(false)}
          className="inline-flex items-center min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          Cancel
        </button>
      </span>
    );
  }

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={() => setConfirming(true)}
      className="inline-flex items-center gap-1.5 min-h-9 rounded-lg border border-[var(--status-danger)]/30 bg-[var(--status-danger-soft)]/70 px-2.5 py-1.5 text-[12px] font-medium text-[var(--status-danger)] hover:bg-[var(--status-danger-soft)] transition-colors cursor-pointer"
    >
      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
      <span>{label}</span>
    </button>
  );
}

/**
 * Focus-trap utility hook for modal dialogs and slide-over sheets.
 */
export function useFocusTrap(
  active: boolean,
  containerRef: React.RefObject<HTMLElement | null>,
  onEscape: () => void,
) {
  useEffect(() => {
    if (!active) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = containerRef.current;

    const getFocusable = () => {
      if (!container) return [] as HTMLElement[];
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
    };

    const frame = window.requestAnimationFrame(() => {
      const focusables = getFocusable();
      (focusables[0] ?? container)?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onEscape();
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = getFocusable();
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [active, containerRef, onEscape]);
}

export function SlideOverSheet({
  open,
  onClose,
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const reduced = useReducedMotion();
  const panelRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, panelRef, onClose);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            key="sheet-panel"
            initial={reduced ? { opacity: 0 } : { x: "100%" }}
            animate={reduced ? { opacity: 1 } : { x: "0%" }}
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }
                : { x: "100%", transition: { duration: 0.18, ease: EASE_OUT } }
            }
            transition={{ duration: 0.26, ease: EASE_DRAWER }}
            className="w-full max-w-[540px] h-full bg-[var(--canvas)] text-[var(--ink)] border-l border-[var(--line)] flex flex-col focus:outline-none"
            style={{ boxShadow: "var(--shadow-sheet)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-[var(--line)] flex items-start justify-between gap-4 bg-[var(--surface)]">
              <div className="min-w-0">
                {eyebrow && (
                  <div className="text-[12px] font-medium text-[var(--brass)] mb-1">{eyebrow}</div>
                )}
                <h2 className="font-editorial text-[24px] font-normal leading-snug text-[var(--ink)]">
                  {title}
                </h2>
                {subtitle && (
                  <p className="text-[13px] text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close panel"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>

            {footer && (
              <div className="px-6 py-4 border-t border-[var(--line)] bg-[var(--surface)] flex items-center justify-end gap-2.5">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Top-level error boundary so unexpected runtime errors render a recovery path.
 */
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "Unexpected application error." };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-svh bg-[var(--canvas)] text-[var(--ink)] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-8 space-y-4">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--status-danger-soft)] text-[var(--status-danger)]">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h1 className="font-editorial text-[28px] leading-tight">
              Something interrupted this page.
            </h1>
            <p className="text-[14px] text-[var(--ink-muted)] leading-relaxed">
              {this.state.message}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-primary"
              >
                Reload page
              </button>
              <a href="/" className="btn-secondary">
                Return home
              </a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
