import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { APPLICATION_STATUSES, formatMoney, type Currency } from "@shared-soundz/core";
import { ConfirmDeleteButton } from "@/components/StudioPrimitives.tsx";
import { apiFetch, type FaqDto } from "@/lib/api.ts";
import {
  AdminSearchBar,
  QueryStateGuard,
  SafeStatusSelect,
  StatusPill,
  SubTabBar,
  type AdminApplicationDto,
  type AdminEmailDto,
  type AdminEnquiryDto,
  type AdminPaymentDto,
  type AdminTeacherDto,
} from "./AdminShared.tsx";

export function RecruitmentAdminSection({
  applications,
  applicationsLoading,
  applicationsError,
  teachers,
  teachersLoading,
  teachersError,
  onChanged,
  onRetry,
}: {
  applications: AdminApplicationDto[];
  applicationsLoading: boolean;
  applicationsError: boolean;
  teachers: AdminTeacherDto[];
  teachersLoading: boolean;
  teachersError: boolean;
  onChanged: () => void;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<"applications" | "faculty">("applications");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.instrumentSpecialisation.toLowerCase().includes(q)
      );
    });
  }, [applications, search, statusFilter]);

  const updateAppStatus = async (id: string, status: string) => {
    try {
      await apiFetch(`/api/admin/applications/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      toast.success("Application status updated.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update application.");
      throw err;
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h1 className="font-editorial text-[34px] leading-none text-[var(--ink)]">Recruitment</h1>
        <SubTabBar
          value={subTab}
          onChange={setSubTab}
          label="Recruitment management tabs"
          items={[
            { id: "applications", label: "Applications", count: applications.length },
            { id: "faculty", label: "Approved Faculty", count: teachers.length },
          ]}
        />
      </div>

      {subTab === "applications" ? (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-app-search"
            search={search}
            onSearch={setSearch}
            placeholder="Search applicants by name, email, or instrument…"
            filterLabel="Filter by application status"
            filterValue={statusFilter}
            onFilterChange={setStatusFilter}
            filterOptions={[
              { value: "all", label: "All statuses" },
              ...APPLICATION_STATUSES.map((s) => ({ value: s, label: s.replace(/_/g, " ") })),
            ]}
          />

          <QueryStateGuard
            isLoading={applicationsLoading}
            isError={applicationsError}
            onRetry={onRetry}
            label="teacher applications"
          >
            <div className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
              {filteredApps.length === 0 ? (
                <div className="p-12 text-center text-[14px] text-[var(--ink-muted)]">
                  {search || statusFilter !== "all"
                    ? "No applications match your filter."
                    : "No educator applications submitted yet."}
                </div>
              ) : (
                filteredApps.map((a) => (
                  <div key={a.id} className="p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="font-medium text-[15.5px] text-[var(--ink)]">
                          {a.fullName}
                        </div>
                        <div className="text-[13px] text-[var(--ink-muted)]">
                          {a.email} · {a.country} · {a.instrumentSpecialisation}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/admin/applications/${a.id}/cv`}
                          className="inline-flex items-center gap-1.5 h-8 rounded-lg border border-[var(--line-strong)] bg-[var(--canvas)] px-3 text-[12px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
                        >
                          <Download className="h-3.5 w-3.5" />
                          CV ({a.cvFilename})
                        </a>
                        <SafeStatusSelect
                          ariaLabel={`Application status for ${a.fullName}`}
                          value={a.status}
                          options={APPLICATION_STATUSES.map((s) => ({
                            value: s,
                            label: s.replace(/_/g, " "),
                          }))}
                          onSave={(next) => updateAppStatus(a.id, next)}
                        />
                      </div>
                    </div>
                    <p className="text-[13.5px] text-[var(--ink-2)] leading-relaxed">
                      {a.biography}
                    </p>
                    <div className="text-[12.5px] text-[var(--ink-muted)] flex flex-wrap gap-x-4 gap-y-1">
                      <span>Experience: {a.teachingExperience}</span>
                      <span>Qualifications: {a.educationalQualifications}</span>
                      <span>Certifications: {a.musicCertifications}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </QueryStateGuard>
        </div>
      ) : (
        <QueryStateGuard
          isLoading={teachersLoading}
          isError={teachersError}
          onRetry={onRetry}
          label="approved faculty"
        >
          <div className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
            {teachers.length === 0 ? (
              <div className="p-12 text-center text-[14px] text-[var(--ink-muted)]">
                No approved faculty members yet.
              </div>
            ) : (
              teachers.map((t) => (
                <div
                  key={t.id}
                  className="p-5 flex flex-wrap items-center justify-between gap-4 text-[13.5px]"
                >
                  <div>
                    <div className="font-medium text-[var(--ink)]">{t.fullName}</div>
                    <div className="text-[12.5px] text-[var(--ink-muted)]">
                      {t.email} · {t.country} · {t.instrumentSpecialisation}
                    </div>
                  </div>
                  <StatusPill value={t.active ? "active" : "archived"} />
                </div>
              ))
            )}
          </div>
        </QueryStateGuard>
      )}
    </div>
  );
}

export function PaymentsAdminSection({
  payments,
  paymentsLoading,
  paymentsError,
  emails,
  emailsLoading,
  emailsError,
  onRetry,
}: {
  payments: AdminPaymentDto[];
  paymentsLoading: boolean;
  paymentsError: boolean;
  emails: AdminEmailDto[];
  emailsLoading: boolean;
  emailsError: boolean;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<"transactions" | "emails">("transactions");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.reference.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.customerEmail.toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h1 className="font-editorial text-[34px] leading-none text-[var(--ink)]">
          Payments &amp; Emails
        </h1>
        <SubTabBar
          value={subTab}
          onChange={setSubTab}
          label="Payments and email logs"
          items={[
            { id: "transactions", label: "Transactions", count: payments.length },
            { id: "emails", label: "Email Log", count: emails.length },
          ]}
        />
      </div>

      {subTab === "transactions" ? (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-pay-search"
            search={search}
            onSearch={setSearch}
            placeholder="Search transactions by reference, customer, or email…"
            filterLabel="Filter by payment status"
            filterValue={statusFilter}
            onFilterChange={setStatusFilter}
            filterOptions={[
              { value: "all", label: "All statuses" },
              { value: "paid", label: "Paid" },
              { value: "pending", label: "Pending" },
              { value: "failed", label: "Failed" },
              { value: "refunded", label: "Refunded" },
            ]}
          />

          <QueryStateGuard
            isLoading={paymentsLoading}
            isError={paymentsError}
            onRetry={onRetry}
            label="transactions"
          >
            <div className="overflow-x-auto rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[var(--canvas)] border-b border-[var(--line)] text-[12px] font-medium text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-3.5 px-5">Reference</th>
                    <th className="py-3.5 px-4">Customer</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Gateway</th>
                    <th className="py-3.5 px-4 text-right">Amount</th>
                    <th className="py-3.5 px-5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredPayments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[var(--ink-muted)]">
                        {search || statusFilter !== "all"
                          ? "No transactions match your filter."
                          : "No transactions recorded yet."}
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-[var(--canvas)]/60">
                        <td className="py-4 px-5 font-data text-[12px]">{p.reference}</td>
                        <td className="py-4 px-4">
                          <div className="font-medium text-[var(--ink)]">{p.customerName}</div>
                          <div className="text-[12px] text-[var(--ink-muted)]">
                            {p.customerEmail}
                          </div>
                        </td>
                        <td className="py-4 px-4 capitalize">{p.kind}</td>
                        <td className="py-4 px-4 capitalize">{p.provider}</td>
                        <td className="py-4 px-4 text-right font-data font-medium text-[var(--ink)]">
                          {formatMoney(p.amount, p.currency as Currency)}
                        </td>
                        <td className="py-4 px-5">
                          <StatusPill value={p.status} />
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
        <QueryStateGuard
          isLoading={emailsLoading}
          isError={emailsError}
          onRetry={onRetry}
          label="email log"
        >
          <div className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
            {emails.length === 0 ? (
              <div className="p-12 text-center text-[13.5px] text-[var(--ink-muted)]">
                No automated emails triggered yet.
              </div>
            ) : (
              emails.map((e) => (
                <div
                  key={e.id}
                  className="p-4 px-5 flex flex-wrap justify-between items-center gap-2 text-[13px]"
                >
                  <div>
                    <div className="font-medium text-[var(--ink)]">{e.subject}</div>
                    <div className="text-[12px] text-[var(--ink-muted)]">To: {e.recipient}</div>
                  </div>
                  <StatusPill value={e.status} />
                </div>
              ))
            )}
          </div>
        </QueryStateGuard>
      )}
    </div>
  );
}

export function GeneralAdminSection({
  settings,
  settingsLoading,
  settingsError,
  faqs,
  faqsLoading,
  faqsError,
  enquiries,
  enquiriesLoading,
  enquiriesError,
  onChanged,
  onRetry,
}: {
  settings: Record<string, string>;
  settingsLoading: boolean;
  settingsError: boolean;
  faqs: FaqDto[];
  faqsLoading: boolean;
  faqsError: boolean;
  enquiries: AdminEnquiryDto[];
  enquiriesLoading: boolean;
  enquiriesError: boolean;
  onChanged: () => void;
  onRetry: () => void;
}) {
  const [subTab, setSubTab] = useState<"settings" | "faqs" | "enquiries">("settings");
  const [form, setForm] = useState<Record<string, string>>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  const [faqQ, setFaqQ] = useState("");
  const [faqA, setFaqA] = useState("");
  const [faqCat, setFaqCat] = useState("Academy");
  const [savingFaq, setSavingFaq] = useState(false);

  const [enquirySearch, setEnquirySearch] = useState("");

  // Sync local form cleanly whenever freshly fetched settings change
  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const filteredEnquiries = useMemo(() => {
    const q = enquirySearch.trim().toLowerCase();
    if (!q) return enquiries;
    return enquiries.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.email.toLowerCase().includes(q) ||
        e.subject.toLowerCase().includes(q),
    );
  }, [enquiries, enquirySearch]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiFetch("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify({ settings: form }),
      });
      toast.success("Site settings saved.");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save site settings.");
    } finally {
      setSavingSettings(false);
    }
  };

  const addFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingFaq(true);
    try {
      await apiFetch("/api/admin/faqs", {
        method: "POST",
        body: JSON.stringify({ category: faqCat, question: faqQ, answer: faqA }),
      });
      toast.success("FAQ added.");
      setFaqQ("");
      setFaqA("");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add FAQ.");
    } finally {
      setSavingFaq(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h1 className="font-editorial text-[34px] leading-none text-[var(--ink)]">
          Content &amp; FAQs
        </h1>
        <SubTabBar
          value={subTab}
          onChange={setSubTab}
          label="Content management tabs"
          items={[
            { id: "settings", label: "Site Settings" },
            { id: "faqs", label: "FAQs", count: faqs.length },
            { id: "enquiries", label: "Enquiries", count: enquiries.length },
          ]}
        />
      </div>

      {subTab === "settings" && (
        <QueryStateGuard
          isLoading={settingsLoading}
          isError={settingsError}
          onRetry={onRetry}
          label="site settings"
        >
          <form
            onSubmit={(e) => void saveSettings(e)}
            className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 sm:p-7 space-y-5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-[13px]">
              {[
                { key: "tagline", label: "Brand Tagline" },
                { key: "businessEmail", label: "Official Business Email" },
                { key: "whatsappNumber", label: "WhatsApp Number" },
                { key: "location", label: "Location & Service Coverage" },
                { key: "heroHeadline", label: "Homepage Hero Headline" },
                { key: "aboutHeading", label: "About Page Heading" },
              ].map((f) => (
                <label key={f.key} className="space-y-1.5 font-medium text-[var(--ink)]">
                  {f.label}
                  <input
                    value={form[f.key] ?? ""}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="conservatory-input"
                  />
                </label>
              ))}
            </div>
            <button type="submit" disabled={savingSettings} className="btn-primary !min-h-10 !py-2">
              {savingSettings ? "Saving…" : "Save settings"}
            </button>
          </form>
        </QueryStateGuard>
      )}

      {subTab === "faqs" && (
        <QueryStateGuard
          isLoading={faqsLoading}
          isError={faqsError}
          onRetry={onRetry}
          label="FAQs"
        >
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 sm:p-7 space-y-6">
            <form
              onSubmit={(e) => void addFaq(e)}
              className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end"
            >
              <label className="space-y-1.5 text-[12.5px] font-medium text-[var(--ink)]">
                Category *
                <input
                  required
                  value={faqCat}
                  onChange={(e) => setFaqCat(e.target.value)}
                  placeholder="Academy"
                  className="conservatory-input"
                />
              </label>
              <label className="md:col-span-3 space-y-1.5 text-[12.5px] font-medium text-[var(--ink)]">
                Question *
                <input
                  required
                  value={faqQ}
                  onChange={(e) => setFaqQ(e.target.value)}
                  placeholder="e.g. Do I need a piano before starting lessons?"
                  className="conservatory-input"
                />
              </label>
              <label className="md:col-span-3 space-y-1.5 text-[12.5px] font-medium text-[var(--ink)]">
                Approved Answer *
                <input
                  required
                  value={faqA}
                  onChange={(e) => setFaqA(e.target.value)}
                  placeholder="Write a clear, concise answer…"
                  className="conservatory-input"
                />
              </label>
              <button type="submit" disabled={savingFaq} className="btn-primary !min-h-10 !py-2">
                {savingFaq ? "Adding…" : "+ Add FAQ"}
              </button>
            </form>

            <div className="divide-y divide-[var(--line)]">
              {faqs.length === 0 ? (
                <p className="py-6 text-center text-[13.5px] text-[var(--ink-muted)]">
                  No FAQs created yet.
                </p>
              ) : (
                faqs.map((f) => (
                  <div key={f.id} className="py-4 flex justify-between items-start gap-4 text-[13px]">
                    <div>
                      <div className="font-medium text-[var(--ink)]">
                        <span className="text-[var(--brass)] font-normal">[{f.category}]</span>{" "}
                        {f.question}
                      </div>
                      <div className="text-[var(--ink-muted)] mt-1 leading-relaxed">{f.answer}</div>
                    </div>
                    <div className="shrink-0">
                      <ConfirmDeleteButton
                        ariaLabel={`Delete FAQ: ${f.question}`}
                        onConfirm={async () => {
                          try {
                            await apiFetch(`/api/admin/faqs/${f.id}`, { method: "DELETE" });
                            toast.success("FAQ deleted.");
                            onChanged();
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Could not delete FAQ.");
                          }
                        }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </QueryStateGuard>
      )}

      {subTab === "enquiries" && (
        <div className="space-y-4">
          <AdminSearchBar
            id="admin-enq-search"
            search={enquirySearch}
            onSearch={setEnquirySearch}
            placeholder="Search enquiries by name, email, or subject…"
          />

          <QueryStateGuard
            isLoading={enquiriesLoading}
            isError={enquiriesError}
            onRetry={onRetry}
            label="enquiries"
          >
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 sm:p-7">
              {filteredEnquiries.length === 0 ? (
                <p className="py-6 text-center text-[13.5px] text-[var(--ink-muted)]">
                  {enquirySearch ? "No enquiries match your search." : "No website enquiries yet."}
                </p>
              ) : (
                <div className="divide-y divide-[var(--line)]">
                  {filteredEnquiries.map((eqItem) => (
                    <div
                      key={eqItem.id}
                      className="py-4 first:pt-0 last:pb-0 flex flex-wrap justify-between gap-4 text-[13px]"
                    >
                      <div>
                        <div className="font-medium text-[var(--ink)]">
                          {eqItem.subject} — {eqItem.fullName}{" "}
                          <span className="font-normal text-[var(--ink-muted)]">
                            ({eqItem.email})
                          </span>
                        </div>
                        <p className="text-[var(--ink-muted)] mt-1 leading-relaxed">
                          {eqItem.message}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={eqItem.status === "replied"}
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/enquiries/${eqItem.id}`, {
                              method: "PATCH",
                              body: JSON.stringify({ status: "replied" }),
                            });
                            toast.success("Marked as replied.");
                            onChanged();
                          } catch (err) {
                            toast.error(
                              err instanceof Error ? err.message : "Could not update enquiry.",
                            );
                          }
                        }}
                        className="self-start btn-secondary !min-h-9 !py-1.5 !px-3.5 !text-[12.5px]"
                      >
                        {eqItem.status === "replied" ? "Replied ✓" : "Mark replied"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </QueryStateGuard>
        </div>
      )}
    </div>
  );
}
