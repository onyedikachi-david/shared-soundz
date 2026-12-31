import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { ENROLMENT_STATUSES, formatMoney, type Currency } from "@shared-soundz/core";
import { ConfirmDeleteButton, SlideOverSheet } from "@/components/StudioPrimitives.tsx";
import { Select } from "@/components/Select.tsx";
import { apiFetch } from "@/lib/api.ts";
import { LessonTimesSheet } from "./LessonTimesSheet.tsx";
import { MoveLessonSheet } from "./MoveLessonSheet.tsx";
import {
  AdminSearchBar,
  LessonLinkField,
  QueryStateGuard,
  SafeStatusSelect,
  StatusPill,
  SubTabBar,
  type AdminProgrammeDto,
  type AdminRegistrationDto,
  type AdminTeacherDto,
} from "./AdminShared.tsx";

const NEEDS_ANSWER = "needs_answer";
const timesOpen = (r: AdminRegistrationDto) =>
  r.paymentStatus === "paid" && r.scheduleStatus !== "approved" && r.enrolmentStatus !== "cancelled";

interface CourseDraft {
  id: string | null;
  instrument: string;
  tier: string;
  title: string;
  overview: string;
  duration: string;
  lessonFrequency: string;
  classFormat: string;
  feeNgn: number;
  feeUsd: number;
  active: boolean;
  objectivesText: string;
  benefitsText: string;
  requirementsText: string;
}

function emptyCourseDraft(): CourseDraft {
  return {
    id: null,
    instrument: "piano",
    tier: "beginner",
    title: "",
    overview: "",
    duration: "12 Weeks (1 Term)",
    lessonFrequency: "2 sessions per week (45 mins each)",
    classFormat: "Live 1-on-1 online video lessons (Google Meet)",
    feeNgn: 95000,
    feeUsd: 95,
    active: true,
    objectivesText: "",
    benefitsText: "",
    requirementsText: "",
  };
}

function draftFromProgramme(p: AdminProgrammeDto): CourseDraft {
  return {
    id: p.id,
    instrument: p.instrument,
    tier: p.tier,
    title: p.title,
    overview: p.overview,
    duration: p.duration,
    lessonFrequency: p.lessonFrequency,
    classFormat: p.classFormat,
    feeNgn: p.feeNgn,
    feeUsd: p.feeUsd,
    active: p.active,
    objectivesText: p.learningObjectives.join("\n"),
    benefitsText: p.benefits.join("\n"),
    requirementsText: p.requirements.join("\n"),
  };
}

function linesToArray(raw: string): string[] {
  return raw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function AcademyAdminSection({
  programmes,
  programmesLoading,
  programmesError,
  registrations,
  registrationsLoading,
  registrationsError,
  teachers,
  onChanged,
  onRetry,
}: {
  programmes: AdminProgrammeDto[];
  programmesLoading: boolean;
  programmesError: boolean;
  registrations: AdminRegistrationDto[];
  registrationsLoading: boolean;
  registrationsError: boolean;
  teachers: AdminTeacherDto[];
  onChanged: () => void;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<"courses" | "enrolments">("courses");
  const [courseSearch, setCourseSearch] = useState("");
  const [regSearch, setRegSearch] = useState("");
  const [regStatusFilter, setRegStatusFilter] = useState("all");

  const [timesRegId, setTimesRegId] = useState<string | null>(null);
  const [moveRegId, setMoveRegId] = useState<string | null>(null);
  const moveReg = registrations.find((r) => r.id === moveRegId);
  const timesReg = registrations.find((r) => r.id === timesRegId);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState<CourseDraft>(emptyCourseDraft);
  const [saving, setSaving] = useState(false);

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return programmes;
    return programmes.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.instrument.toLowerCase().includes(q) ||
        p.tier.toLowerCase().includes(q),
    );
  }, [programmes, courseSearch]);

  const filteredRegs = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return registrations.filter((r) => {
      if (regStatusFilter === NEEDS_ANSWER) {
        const waiting = timesOpen(r) && r.scheduleStatus === "requested";
        if (!waiting && !r.moveRequests) return false;
      } else if (regStatusFilter !== "all" && r.enrolmentStatus !== regStatusFilter) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.instrument.toLowerCase().includes(q)
      );
    });
  }, [registrations, regSearch, regStatusFilter]);

  const openNewCourse = () => {
    setDraft(emptyCourseDraft());
    setSheetOpen(true);
  };

  const openEditCourse = (p: AdminProgrammeDto) => {
    setDraft(draftFromProgramme(p));
    setSheetOpen(true);
  };

  const saveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        instrument: draft.instrument,
        tier: draft.tier,
        title: draft.title,
        overview: draft.overview,
        duration: draft.duration,
        lessonFrequency: draft.lessonFrequency,
        classFormat: draft.classFormat,
        feeNgn: Number(draft.feeNgn) || 0,
        feeUsd: Number(draft.feeUsd) || 0,
        active: draft.active,
        learningObjectives: linesToArray(draft.objectivesText),
        benefits: linesToArray(draft.benefitsText),
        requirements: linesToArray(draft.requirementsText),
      };
      if (draft.id) {
        await apiFetch(`/api/admin/programmes/${draft.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        toast.success("Course updated.");
      } else {
        await apiFetch("/api/admin/programmes", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        toast.success("Course published.");
      }
      setSheetOpen(false);
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save course.");
    } finally {
      setSaving(false);
    }
  };

  const toggleArchive = async (p: AdminProgrammeDto) => {
    try {
      await apiFetch(`/api/admin/programmes/${p.id}`, {
        method: "PUT",
        body: JSON.stringify({
          instrument: p.instrument,
          tier: p.tier,
          title: p.title,
          overview: p.overview,
          learningObjectives: p.learningObjectives,
          duration: p.duration,
          lessonFrequency: p.lessonFrequency,
          classFormat: p.classFormat,
          benefits: p.benefits,
          requirements: p.requirements,
          feeNgn: p.feeNgn,
          feeUsd: p.feeUsd,
          active: !p.active,
        }),
      });
      toast.success(p.active ? "Course archived." : "Course restored.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update course status.");
    }
  };

  const deleteCourse = async (p: AdminProgrammeDto) => {
    try {
      await apiFetch(`/api/admin/programmes/${p.id}`, { method: "DELETE" });
      toast.success("Course deleted.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete course.");
    }
  };

  const updateRegistration = async (
    id: string,
    patch: { enrolmentStatus?: string; assignedTeacherId?: string | null },
  ) => {
    try {
      await apiFetch(`/api/admin/registrations/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      toast.success("Registration updated.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update registration.");
      throw err;
    }
  };

  const saveLessonLink = async (id: string, url: string) => {
    try {
      const res = await apiFetch<{ updatedLessons: number }>(
        `/api/admin/registrations/${id}/lesson-link`,
        { method: "PUT", body: JSON.stringify({ url }) },
      );
      toast.success(
        `Link ${url ? "added to" : "removed from"} ${res.updatedLessons} upcoming lesson(s).`,
      );
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the lesson link.");
      throw err;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <h1 className="font-editorial text-[34px] leading-none text-[var(--ink)]">
            Online Academy
          </h1>
          <SubTabBar
            value={subTab}
            onChange={setSubTab}
            label="Academy management tabs"
            items={[
              { id: "courses", label: "Courses", count: programmes.length },
              { id: "enrolments", label: "Enrolments", count: registrations.length },
            ]}
          />
        </div>

        {subTab === "courses" && (
          <button type="button" onClick={openNewCourse} className="btn-primary !min-h-10 !py-2">
            <Plus className="h-4 w-4" />
            New Course
          </button>
        )}
      </div>

      {subTab === "courses" ? (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-course-search"
            search={courseSearch}
            onSearch={setCourseSearch}
            placeholder="Search courses by title, instrument, or tier…"
          />

          <QueryStateGuard
            isLoading={programmesLoading}
            isError={programmesError}
            onRetry={onRetry}
            label="courses"
          >
            <div className="overflow-x-auto card">
              <table className="w-full text-left text-[15px]">
                <thead className="bg-[var(--canvas)] border-b border-[var(--line)] text-[14px] font-medium text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3.5 px-5">Course</th>
                    <th className="py-3.5 px-4">Pace</th>
                    <th className="py-3.5 px-4 text-right">NGN / USD</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredCourses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[var(--ink-muted)]">
                        {courseSearch
                          ? "No courses match your search."
                          : "No academy courses created yet."}
                      </td>
                    </tr>
                  ) : (
                    filteredCourses.map((p) => (
                      <tr key={p.id} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-5">
                          <div className="font-medium text-[var(--ink)]">{p.title}</div>
                          <div className="text-[14px] capitalize text-[var(--ink-muted)]">
                            {p.instrument}, {p.tier}
                            {p.enrolledCount ? `, ${p.enrolledCount} enrolled` : ""}
                          </div>
                        </td>
                        <td className="py-4 px-4 text-[var(--ink-2)]">
                          <div>{p.duration}</div>
                          <div className="text-[14px] text-[var(--ink-muted)]">
                            {p.lessonFrequency}
                          </div>
                        </td>
                        <td className="py-4 px-4 text-right font-data whitespace-nowrap">
                          <div className="font-medium text-[var(--ink)]">
                            {formatMoney(p.feeNgn, "NGN")}
                          </div>
                          <div className="text-[14px] text-[var(--ink-muted)]">
                            {formatMoney(p.feeUsd, "USD")}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <StatusPill value={p.active ? "active" : "archived"} />
                        </td>
                        <td className="py-4 px-5">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditCourse(p)}
                              className="inline-flex items-center gap-1 min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleArchive(p)}
                              className="inline-flex items-center gap-1 min-h-9 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 text-[14px] font-medium text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                            >
                              {p.active ? (
                                <>
                                  <Archive className="h-3.5 w-3.5" />
                                  Archive
                                </>
                              ) : (
                                <>
                                  <ArchiveRestore className="h-3.5 w-3.5" />
                                  Restore
                                </>
                              )}
                            </button>
                            <ConfirmDeleteButton
                              ariaLabel={`Delete course ${p.title}`}
                              onConfirm={() => deleteCourse(p)}
                            />
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </QueryStateGuard>
        </div>
      ) : (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-reg-search"
            search={regSearch}
            onSearch={setRegSearch}
            placeholder="Search students by name, email, or reference…"
            filterLabel="Filter by enrolment status"
            filterValue={regStatusFilter}
            onFilterChange={setRegStatusFilter}
            filterOptions={[
              { value: "all", label: "All statuses" },
              { value: NEEDS_ANSWER, label: "Needs your answer" },
              ...ENROLMENT_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") })),
            ]}
          />

          <QueryStateGuard
            isLoading={registrationsLoading}
            isError={registrationsError}
            onRetry={onRetry}
            label="student enrolments"
          >
            <div className="overflow-x-auto card">
              <table className="w-full text-left text-[14.5px]">
                <thead className="bg-[var(--canvas)] border-b border-[var(--line)] text-[14px] font-medium text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3.5 px-5">Student</th>
                    <th className="py-3.5 px-4">Course &amp; Schedule</th>
                    <th className="py-3.5 px-4">Payment</th>
                    <th className="py-3.5 px-4">Enrolment Status</th>
                    <th className="py-3.5 px-4">Assigned Teacher</th>
                    <th className="py-3.5 px-5">Lesson Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredRegs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[var(--ink-muted)]">
                        {regSearch || regStatusFilter !== "all"
                          ? "No student enrolments match your filter."
                          : "No student enrolments submitted yet."}
                      </td>
                    </tr>
                  ) : (
                    filteredRegs.map((r) => (
                      <tr key={r.id} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-5">
                          <div className="font-medium text-[var(--ink)]">{r.fullName}</div>
                          <div className="text-[14px] text-[var(--ink-muted)]">{r.email}</div>
                          {r.additionalInfo && (
                            <p className="mt-1 max-w-[260px] whitespace-pre-line text-[14.5px] text-[var(--ink-2)]">
                              {r.additionalInfo}
                            </p>
                          )}
                          <div className="font-data text-[13px] text-[var(--ink-muted)] mt-0.5">
                            {r.reference}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="capitalize font-medium text-[var(--ink)]">
                            {r.instrument}, {r.tier}
                          </div>
                          <div className="text-[14px] text-[var(--ink-muted)]">
                            {r.preferredDays}, {r.preferredTime} ({r.timezone})
                          </div>
                          {r.scheduleStatus === "approved" && r.enrolmentStatus !== "cancelled" && (
                            <div className="mt-2">
                              <button
                                type="button"
                                onClick={() => setMoveRegId(r.id)}
                                aria-label={`Move a lesson for ${r.fullName}`}
                                className={
                                  r.moveRequests
                                    ? "btn-primary !min-h-10 !py-1.5 !px-3.5 !text-[14.5px] whitespace-nowrap"
                                    : "textlink text-[14.5px]"
                                }
                              >
                                {r.moveRequests
                                  ? `Answer ${r.moveRequests} move ${r.moveRequests === 1 ? "request" : "requests"}`
                                  : "Move a lesson"}
                              </button>
                            </div>
                          )}
                          {timesOpen(r) && (
                            <div className="mt-2 space-y-2">
                              {r.scheduleStatus === "proposed" && (
                                <p className="text-[14px] text-[var(--ink-2)]">
                                  Waiting for the student: {r.proposedDays}, {r.proposedTime}
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => setTimesRegId(r.id)}
                                aria-label={`Lesson times for ${r.fullName}`}
                                className={`${r.scheduleStatus === "proposed" ? "btn-secondary" : "btn-primary"} !min-h-10 !py-1.5 !px-3.5 !text-[14.5px] whitespace-nowrap`}
                              >
                                {r.scheduleStatus === "proposed" ? "Change times" : "Approve times"}
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4 space-y-1">
                          <div className="font-data font-medium text-[var(--ink)]">
                            {formatMoney(r.amount, r.currency as Currency)}
                          </div>
                          <StatusPill value={r.paymentStatus} />
                        </td>
                        <td className="py-4 px-4">
                          <SafeStatusSelect
                            ariaLabel={`Enrolment status for ${r.fullName}`}
                            value={r.enrolmentStatus}
                            options={ENROLMENT_STATUSES.map((s) => ({
                              value: s,
                              label: s.replace(/_/g, " "),
                            }))}
                            onSave={(next) => updateRegistration(r.id, { enrolmentStatus: next })}
                          />
                        </td>
                        <td className="py-4 px-4">
                          <SafeStatusSelect
                            ariaLabel={`Assigned teacher for ${r.fullName}`}
                            value={r.assignedTeacherId ?? ""}
                            options={[
                              { value: "", label: "Unassigned" },
                              ...teachers.map((t) => ({ value: t.id, label: t.fullName })),
                            ]}
                            onSave={(next) =>
                              updateRegistration(r.id, { assignedTeacherId: next || null })
                            }
                          />
                        </td>
                        <td className="py-4 px-5">
                          <LessonLinkField
                            studentName={r.fullName}
                            value={r.lessonLink}
                            onSave={(next) => saveLessonLink(r.id, next)}
                          />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </QueryStateGuard>
        </div>
      )}

      {moveReg && (
        <MoveLessonSheet
          key={moveReg.id}
          registration={moveReg}
          onClose={() => setMoveRegId(null)}
          onChanged={onChanged}
        />
      )}

      {timesReg && (
        <LessonTimesSheet
          key={timesReg.id}
          registration={timesReg}
          programme={programmes.find((p) => p.id === timesReg.programmeId)}
          teachers={teachers}
          onClose={() => setTimesRegId(null)}
          onChanged={onChanged}
        />
      )}

      {/* Create / Edit Course Sheet (includes Learning Objectives, Benefits & Requirements) */}
      <SlideOverSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        eyebrow="Academy Syllabus"
        title={draft.id ? "Edit Course" : "Create New Course"}
        footer={
          <>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="btn-secondary !min-h-10 !py-2"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-course-form"
              disabled={saving}
              className="btn-primary !min-h-10 !py-2"
            >
              {saving ? "Saving…" : draft.id ? "Save Changes" : "Publish Course"}
            </button>
          </>
        }
      >
        <form id="admin-course-form" onSubmit={(e) => void saveCourse(e)} className="space-y-4">
          <label className="block space-y-1.5 text-[14.5px] font-medium">
            Course Title *
            <input
              required
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="e.g. Online Piano — Beginner Foundations"
              className="conservatory-input"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-[14.5px] font-medium">
              Instrument *
              <Select
                ariaLabel="Instrument"
                value={draft.instrument}
                onChange={(next) => setDraft({ ...draft, instrument: next })}
                options={[
                  { value: "piano", label: "Piano" },
                  { value: "violin", label: "Violin" },
                  { value: "guitar", label: "Guitar" },
                  { value: "voice", label: "Voice" },
                  { value: "theory", label: "Music Theory" },
                ]}
              />
            </label>
            <label className="block space-y-1.5 text-[14.5px] font-medium">
              Tier *
              <Select
                ariaLabel="Tier"
                value={draft.tier}
                onChange={(next) => setDraft({ ...draft, tier: next })}
                options={[
                  { value: "beginner", label: "Beginner" },
                  { value: "intermediate", label: "Intermediate" },
                  { value: "premium", label: "Premium" },
                ]}
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-[14.5px] font-medium">
            Overview *
            <textarea
              required
              rows={3}
              value={draft.overview}
              onChange={(e) => setDraft({ ...draft, overview: e.target.value })}
              className="conservatory-input"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-[14.5px] font-medium">
              Fee (NGN) *
              <input
                required
                type="number"
                min={0}
                value={draft.feeNgn}
                onChange={(e) => setDraft({ ...draft, feeNgn: Number(e.target.value) })}
                className="conservatory-input font-data"
              />
            </label>
            <label className="block space-y-1.5 text-[14.5px] font-medium">
              Fee (USD) *
              <input
                required
                type="number"
                min={0}
                value={draft.feeUsd}
                onChange={(e) => setDraft({ ...draft, feeUsd: Number(e.target.value) })}
                className="conservatory-input font-data"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5 text-[14.5px] font-medium">
              Duration *
              <input
                required
                value={draft.duration}
                onChange={(e) => setDraft({ ...draft, duration: e.target.value })}
                className="conservatory-input"
              />
            </label>
            <label className="block space-y-1.5 text-[14.5px] font-medium">
              Lesson Frequency *
              <input
                required
                value={draft.lessonFrequency}
                onChange={(e) => setDraft({ ...draft, lessonFrequency: e.target.value })}
                className="conservatory-input"
              />
            </label>
          </div>

          <label className="block space-y-1.5 text-[14.5px] font-medium">
            Class Format *
            <input
              required
              value={draft.classFormat}
              onChange={(e) => setDraft({ ...draft, classFormat: e.target.value })}
              className="conservatory-input"
            />
          </label>

          <label className="block space-y-1.5 text-[14.5px] font-medium">
            Learning Objectives (one per line)
            <textarea
              rows={3}
              value={draft.objectivesText}
              onChange={(e) => setDraft({ ...draft, objectivesText: e.target.value })}
              placeholder="Hand posture and finger independence&#10;Basic sight-reading"
              className="conservatory-input"
            />
          </label>

          <label className="block space-y-1.5 text-[14.5px] font-medium">
            Programme Benefits (one per line)
            <textarea
              rows={3}
              value={draft.benefitsText}
              onChange={(e) => setDraft({ ...draft, benefitsText: e.target.value })}
              placeholder="Weekly written practice notes&#10;Dedicated Google Meet room"
              className="conservatory-input"
            />
          </label>

          <label className="block space-y-1.5 text-[14.5px] font-medium">
            Student Requirements (one per line)
            <textarea
              rows={3}
              value={draft.requirementsText}
              onChange={(e) => setDraft({ ...draft, requirementsText: e.target.value })}
              placeholder="61-key or 88-key keyboard / acoustic piano&#10;Stable internet connection"
              className="conservatory-input"
            />
          </label>

          <label className="inline-flex items-center gap-2 text-[15px] font-medium text-[var(--ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={draft.active}
              onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Visible for public enrolment
          </label>
        </form>
      </SlideOverSheet>
    </div>
  );
}
