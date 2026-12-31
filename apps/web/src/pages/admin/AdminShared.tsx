import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, Check, Search, X } from "lucide-react";
import { Select } from "@/components/Select.tsx";
import type { ProgrammeDto } from "@/lib/api.ts";

export type AdminProgrammeDto = ProgrammeDto & { enrolledCount?: number };

export interface AdminRegistrationDto {
  id: string;
  reference: string;
  instrument: string;
  tier: string;
  fullName: string;
  email: string;
  phone: string;
  country: string;
  timezone: string;
  preferredDays: string;
  preferredTime: string;
  programmeId: string;
  scheduleStatus: "requested" | "proposed" | "approved" | string;
  proposedDays: string;
  proposedTime: string;
  moveRequests: number;
  currency: string;
  amount: number;
  paymentStatus: string;
  enrolmentStatus: string;
  assignedTeacherId: string | null;
  lessonLink: string;
  adminNotes: string;
  additionalInfo?: string;
  createdAt: string;
}

export interface AdminOrderDto {
  id: string;
  reference: string;
  customerName: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  shippingZone: string;
  total: number;
  currency: string;
  paymentStatus: string;
  orderStatus: string;
  trackingNotes: string;
  items: Array<{ name: string; quantity: number }>;
  createdAt: string;
}

export interface AdminApplicationDto {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  country: string;
  instrumentSpecialisation: string;
  teachingExperience: string;
  educationalQualifications: string;
  musicCertifications: string;
  biography: string;
  cvFilename: string;
  portfolioUrl: string;
  status: string;
  interviewNotes: string;
  interviewDecision: string;
  createdAt: string;
}

export interface AdminTeacherDto {
  id: string;
  fullName: string;
  email: string;
  country: string;
  instrumentSpecialisation: string;
  active: boolean;
  phone: string;
  qualifications: string;
  biography: string;
  instruments: string[];
  photoUrl: string;
  portfolioUrl: string;
  reviewStatus: "draft" | "submitted" | "approved";
  missing: string[];
  bookable: boolean;
  /** Null when no account is linked to the profile yet. */
  emailConfirmed: boolean | null;
  rating: number | null;
  reviews: number;
  students: number;
}

export interface AdminPaymentDto {
  id: string;
  reference: string;
  kind: string;
  provider: string;
  currency: string;
  amount: number;
  status: string;
  customerName: string;
  customerEmail: string;
  createdAt: string;
}

export interface AdminEmailDto {
  id: string;
  recipient: string;
  subject: string;
  kind: string;
  status: string;
  createdAt: string;
}

export interface AdminEnquiryDto {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: string;
  createdAt: string;
}

export function SubTabBar<T extends string>({
  value,
  onChange,
  items,
  label = "Section views",
}: {
  value: T;
  onChange: (next: T) => void;
  items: Array<{ id: T; label: string; count?: number }>;
  label?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex flex-wrap gap-3"
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className="pick"
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="font-data text-[13px] opacity-75">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function StatusPill({ value }: { value: string }) {
  const v = value.toLowerCase();
  let tone = "bg-[var(--surface-subtle)] text-[var(--ink-2)]";
  if (
    ["paid", "confirmed", "active", "completed", "delivered", "approved", "sent", "replied"].includes(
      v,
    )
  ) {
    tone = "bg-[var(--status-ok-soft)] text-[var(--status-ok)]";
  } else if (["failed", "rejected", "cancelled", "refunded"].includes(v)) {
    tone = "bg-[var(--status-danger-soft)] text-[var(--status-danger)]";
  } else if (
    ["to approve", "pending", "awaiting_payment", "submitted", "under_review", "shortlisted", "processing", "shipped", "new"].includes(
      v,
    )
  ) {
    tone = "bg-[var(--status-warn-soft)] text-[var(--status-warn)]";
  } else if (v === "archived") {
    tone = "bg-[var(--surface-subtle)] text-[var(--ink-muted)]";
  }

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium capitalize whitespace-nowrap ${tone}`}
    >
      {value.replace(/_/g, " ")}
    </span>
  );
}

export function QueryStateGuard({
  isLoading,
  isError,
  onRetry,
  label,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  label: string;
  children: ReactNode;
}) {
  if (isError) {
    return (
      <div className="rounded-2xl border border-[var(--status-danger)]/30 bg-[var(--surface)] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-[15.5px] text-[var(--ink)]">
          <AlertCircle className="h-4 w-4 text-[var(--status-danger)] shrink-0" />
          <span>Could not load {label}. Check your connection and try again.</span>
        </div>
        <button type="button" onClick={onRetry} className="btn-secondary !min-h-9 !py-1.5">
          Retry
        </button>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div className="card p-6 space-y-3 animate-pulse">
        <div className="h-5 w-48 rounded bg-[var(--surface-subtle)]" />
        <div className="h-10 w-full rounded bg-[var(--surface-subtle)]" />
        <div className="h-10 w-full rounded bg-[var(--surface-subtle)]" />
        <div className="h-10 w-3/4 rounded bg-[var(--surface-subtle)]" />
      </div>
    );
  }
  return <>{children}</>;
}

export function AdminSearchBar({
  search,
  onSearch,
  placeholder,
  id,
  filterValue,
  onFilterChange,
  filterLabel,
  filterOptions,
}: {
  search: string;
  onSearch: (v: string) => void;
  placeholder: string;
  id: string;
  filterValue?: string;
  onFilterChange?: (v: string) => void;
  filterLabel?: string;
  filterOptions?: Array<{ value: string; label: string }>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="relative flex-1 min-w-[210px] max-w-sm">
        <label htmlFor={id} className="sr-only">
          {placeholder}
        </label>
        <Search
          aria-hidden="true"
          className="h-4 w-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <input
          id={id}
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          className="conservatory-input !pl-9 !pr-8 !py-2 !text-[14.5px]"
        />
        {search && (
          <button
            type="button"
            onClick={() => onSearch("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {filterOptions && onFilterChange && (
        <div>
          <label htmlFor={`${id}-filter`} className="sr-only">
            {filterLabel ?? "Filter records"}
          </label>
          <Select
            id={`${id}-filter`}
            ariaLabel={filterLabel ?? "Filter records"}
            value={filterValue ?? ""}
            onChange={onFilterChange}
            options={filterOptions}
            size="sm"
            align="end"
            minMenuWidth={180}
            className="!w-auto !py-2 !pl-3 !pr-2.5 !text-[14.5px]"
          />
        </div>
      )}
    </div>
  );
}

/** Sets one meeting link on all of a student's upcoming lessons. */
export function LessonLinkField({
  studentName,
  value,
  onSave,
}: {
  studentName: string;
  value: string;
  onSave: (next: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const dirty = draft.trim() !== value;

  return (
    <form
      className="flex items-center gap-1.5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await onSave(draft.trim());
        } catch {
          // The caller reports the error; keep the draft so it can be corrected
        } finally {
          setSaving(false);
        }
      }}
    >
      <input
        type="url"
        aria-label={`Lesson link for ${studentName}`}
        value={draft}
        disabled={saving}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Paste Meet or Zoom link"
        className="conservatory-input !w-[210px] !py-1.5 !text-[14px]"
      />
      {dirty && (
        <button
          type="submit"
          disabled={saving}
          className="h-8 rounded-lg bg-[var(--accent)] text-white px-2.5 text-[14px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
        >
          {saving ? "…" : "Save"}
        </button>
      )}
    </form>
  );
}

/**
 * Prevents accidental instant live mutations on `<select>` change:
 * requires clicking explicit Save (or Cancel) once the value differs from server state.
 */
export function SafeStatusSelect({
  ariaLabel,
  value,
  options,
  onSave,
}: {
  ariaLabel: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onSave: (next: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const dirty = draft !== value;

  return (
    <div className="inline-flex items-center gap-1.5">
      <Select
        ariaLabel={ariaLabel}
        value={draft}
        disabled={saving}
        onChange={setDraft}
        options={options}
        size="sm"
        minMenuWidth={168}
        className="!w-auto !text-[14px]"
      />
      {dirty && (
        <>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSave(draft);
              } finally {
                setSaving(false);
              }
            }}
            aria-label={`Save ${ariaLabel}`}
            className="inline-flex items-center gap-1 h-8 rounded-lg bg-[var(--accent)] text-white px-2.5 text-[14px] font-medium hover:bg-[var(--accent-hover)] disabled:opacity-50 cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            {saving ? "…" : "Save"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => setDraft(value)}
            aria-label={`Cancel ${ariaLabel}`}
            className="inline-flex items-center h-8 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-[14px] text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}
