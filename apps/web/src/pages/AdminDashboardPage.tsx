import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowUpRight,
  CreditCard,
  DatabaseBackup,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShoppingBag,
  Users,
  X,
} from "lucide-react";
import { formatMoney, type Currency } from "@shared-soundz/core";
import { ChangePasswordCard } from "@/components/ChangePasswordCard.tsx";
import { AppLink, BrandMark, useFocusTrap } from "@/components/StudioPrimitives.tsx";
import { apiFetch, type FaqDto, type ProductDto } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";
import { AcademyAdminSection } from "./admin/AdminAcademySection.tsx";
import {
  GeneralAdminSection,
  PaymentsAdminSection,
  RecruitmentAdminSection,
} from "./admin/AdminOperationsSections.tsx";
import {
  QueryStateGuard,
  StatusPill,
  SubTabBar,
  type AdminApplicationDto,
  type AdminEmailDto,
  type AdminEnquiryDto,
  type AdminOrderDto,
  type AdminPaymentDto,
  type AdminProgrammeDto,
  type AdminRegistrationDto,
  type AdminTeacherDto,
} from "./admin/AdminShared.tsx";
import { StoreAdminSection } from "./admin/AdminStoreSection.tsx";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;
const SIDEBAR_STORAGE_KEY = "ssmc_admin_sidebar_collapsed";

type AdminTab = "overview" | "academy" | "store" | "recruitment" | "payments" | "general";

const TAB_LABELS: Record<AdminTab, string> = {
  overview: "Overview",
  academy: "Online Academy",
  store: "Music Store",
  recruitment: "Recruitment",
  payments: "Payments & Emails",
  general: "Content & FAQs",
};

export function AdminDashboardPage() {
  const { user, authLoading, logout, refetchBootstrap } = useApp();
  const qc = useQueryClient();
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [overviewFeed, setOverviewFeed] = useState<"enrolments" | "orders">("enrolments");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(mobileNavOpen, mobileDrawerRef, () => setMobileNavOpen(false));

  const toggleDesktopSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Safe shortcut: ignore ⌘B / Ctrl+B while typing in any input/textarea/select/editable element
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleDesktopSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const isAdmin = user?.role === "admin";

  const overviewQ = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () =>
      apiFetch<{
        metrics: {
          totalRegistrations: number;
          confirmedEnrolments: number;
          unpaidRegistrations: number;
          totalOrders: number;
          paidOrders: number;
          lowStockProducts: number;
          pendingApplications: number;
          approvedTeachers: number;
          unreadEnquiries: number;
          revenueNgn: number;
          revenueUsd: number;
        };
      }>("/api/admin/overview"),
    enabled: isAdmin,
  });

  const programmesQ = useQuery({
    queryKey: ["admin-programmes"],
    queryFn: () => apiFetch<{ programmes: AdminProgrammeDto[] }>("/api/admin/programmes"),
    enabled: isAdmin && (tab === "academy" || tab === "overview"),
  });

  const registrationsQ = useQuery({
    queryKey: ["admin-registrations"],
    queryFn: () => apiFetch<{ registrations: AdminRegistrationDto[] }>("/api/admin/registrations"),
    enabled: isAdmin && (tab === "academy" || tab === "overview"),
  });

  const productsQ = useQuery({
    queryKey: ["admin-products"],
    queryFn: () => apiFetch<{ products: ProductDto[] }>("/api/admin/products"),
    enabled: isAdmin && tab === "store",
  });

  const ordersQ = useQuery({
    queryKey: ["admin-orders"],
    queryFn: () => apiFetch<{ orders: AdminOrderDto[] }>("/api/admin/orders"),
    enabled: isAdmin && (tab === "store" || tab === "overview"),
  });

  const applicationsQ = useQuery({
    queryKey: ["admin-applications"],
    queryFn: () => apiFetch<{ applications: AdminApplicationDto[] }>("/api/admin/applications"),
    enabled: isAdmin && tab === "recruitment",
  });

  const teachersQ = useQuery({
    queryKey: ["admin-teachers"],
    queryFn: () => apiFetch<{ teachers: AdminTeacherDto[] }>("/api/admin/teachers"),
    enabled: isAdmin && (tab === "recruitment" || tab === "academy"),
  });

  const paymentsQ = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () => apiFetch<{ payments: AdminPaymentDto[] }>("/api/admin/payments"),
    enabled: isAdmin && tab === "payments",
  });

  const emailsQ = useQuery({
    queryKey: ["admin-emails"],
    queryFn: () => apiFetch<{ emails: AdminEmailDto[] }>("/api/admin/emails"),
    enabled: isAdmin && (tab === "payments" || tab === "general"),
  });

  const enquiriesQ = useQuery({
    queryKey: ["admin-enquiries"],
    queryFn: () => apiFetch<{ enquiries: AdminEnquiryDto[] }>("/api/admin/enquiries"),
    enabled: isAdmin && tab === "general",
  });

  const faqsQ = useQuery({
    queryKey: ["admin-faqs"],
    queryFn: () => apiFetch<{ faqs: FaqDto[] }>("/api/admin/faqs"),
    enabled: isAdmin && tab === "general",
  });

  const settingsQ = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => apiFetch<{ settings: Record<string, string> }>("/api/admin/settings"),
    enabled: isAdmin && tab === "general",
  });

  const refreshAll = () => {
    void qc.invalidateQueries({ queryKey: ["admin-overview"] });
    void qc.invalidateQueries({ queryKey: ["admin-programmes"] });
    void qc.invalidateQueries({ queryKey: ["admin-registrations"] });
    void qc.invalidateQueries({ queryKey: ["admin-products"] });
    void qc.invalidateQueries({ queryKey: ["admin-orders"] });
    void qc.invalidateQueries({ queryKey: ["admin-applications"] });
    void qc.invalidateQueries({ queryKey: ["admin-teachers"] });
    void qc.invalidateQueries({ queryKey: ["admin-payments"] });
    void qc.invalidateQueries({ queryKey: ["admin-emails"] });
    void qc.invalidateQueries({ queryKey: ["admin-enquiries"] });
    void qc.invalidateQueries({ queryKey: ["admin-faqs"] });
    void qc.invalidateQueries({ queryKey: ["admin-settings"] });
    refetchBootstrap();
  };

  if (authLoading) {
    return (
      <main id="main-content" className="min-h-svh bg-[var(--canvas)] flex items-center justify-center p-4">
        <div className="flex items-center gap-3 text-[14px] font-medium text-[var(--ink-muted)]">
          <BrandMark size={30} />
          <span>Opening Conservatory Administration…</span>
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main
        id="main-content"
        className="min-h-svh bg-[var(--canvas)] flex flex-col items-center justify-center px-5 py-20 text-center space-y-5"
      >
        <AppLink to="/" className="inline-flex items-center gap-2.5 mb-2">
          <BrandMark size={30} />
          <span className="font-editorial text-[20px] text-[var(--ink)]">Shared Soundz</span>
        </AppLink>
        <p className="text-[13px] font-medium text-[var(--brass)]">Restricted Workspace</p>
        <h1 className="font-editorial text-[42px] leading-[1.06] text-[var(--ink)]">
          Administrator sign-in required.
        </h1>
        <p className="text-[15px] text-[var(--ink-muted)] max-w-sm leading-relaxed">
          Sign in with an administrator account to manage courses, inventory, recruitment, and site
          content.
        </p>
        <div className="pt-2 flex flex-wrap gap-3 justify-center">
          <AppLink to="/login" className="btn-primary">
            Sign in
            <ArrowUpRight className="h-4 w-4" />
          </AppLink>
          <AppLink to="/" className="btn-secondary">
            Return to site
          </AppLink>
        </div>
      </main>
    );
  }

  const metrics = overviewQ.data?.metrics;

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "academy", label: "Online Academy", icon: GraduationCap, badge: metrics?.unpaidRegistrations },
    { id: "store", label: "Music Store", icon: ShoppingBag, badge: metrics?.lowStockProducts },
    { id: "recruitment", label: "Recruitment", icon: Users, badge: metrics?.pendingApplications },
    { id: "payments", label: "Payments & Emails", icon: CreditCard },
    { id: "general", label: "Content & FAQs", icon: Settings, badge: metrics?.unreadEnquiries },
  ];

  const selectTab = (next: AdminTab) => {
    setTab(next);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-svh bg-[var(--canvas)] text-[var(--ink)] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-[var(--stage)] focus:px-4 focus:py-2.5 focus:text-[13px] focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Administration sections"
        className={`hidden lg:flex flex-col shrink-0 bg-[var(--surface)] border-r border-[var(--line)] sticky top-0 h-dvh transition-[width] duration-200 ${
          sidebarCollapsed ? "w-[72px]" : "w-[252px]"
        }`}
      >
        <div
          className={`h-16 px-4 border-b border-[var(--line)] flex items-center ${
            sidebarCollapsed ? "justify-center" : "justify-between gap-2"
          }`}
        >
          {!sidebarCollapsed && (
            <AppLink to="/" className="inline-flex items-center gap-2.5 min-w-0">
              <BrandMark size={26} />
              <span className="font-editorial text-[19px] text-[var(--ink)] truncate">
                Shared Soundz
              </span>
            </AppLink>
          )}
          <button
            type="button"
            onClick={toggleDesktopSidebar}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--line)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            const badgeCount = item.badge && item.badge > 0 ? item.badge : 0;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                aria-label={
                  sidebarCollapsed
                    ? `${item.label}${badgeCount > 0 ? ` (${badgeCount} pending)` : ""}`
                    : undefined
                }
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => selectTab(item.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
                  sidebarCollapsed ? "justify-center" : "justify-between"
                } ${
                  active
                    ? "bg-[var(--stage)] text-white"
                    : "text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && badgeCount > 0 && (
                  <span
                    className={`font-data text-[11px] rounded-full px-2 py-0.5 ${
                      active
                        ? "bg-white/20 text-[var(--champagne)]"
                        : "bg-[var(--brass-soft)] text-[var(--brass)]"
                    }`}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--line)] space-y-1.5">
          <AppLink
            to="/"
            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] ${
              sidebarCollapsed ? "justify-center" : ""
            }`}
          >
            <ArrowUpRight className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Live Site</span>}
          </AppLink>
          <button
            type="button"
            onClick={() => void logout()}
            className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] cursor-pointer ${
              sidebarCollapsed ? "justify-center" : ""
            }`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence initial={false}>
        {mobileNavOpen && (
          <motion.div
            key="admin-mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }}
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden fixed inset-0 z-50 flex bg-black/45"
            role="dialog"
            aria-modal="true"
            aria-label="Administration navigation"
          >
            <motion.div
              ref={mobileDrawerRef}
              tabIndex={-1}
              initial={reduced ? { opacity: 0 } : { x: "-100%" }}
              animate={reduced ? { opacity: 1 } : { x: "0%" }}
              exit={reduced ? { opacity: 0 } : { x: "-100%" }}
              transition={{ duration: 0.24, ease: EASE_DRAWER }}
              onClick={(e) => e.stopPropagation()}
              className="w-[min(300px,84vw)] h-dvh bg-[var(--surface)] border-r border-[var(--line)] flex flex-col focus:outline-none"
            >
              <div className="h-16 px-4 border-b border-[var(--line)] flex items-center justify-between">
                <div className="inline-flex items-center gap-2.5">
                  <BrandMark size={26} />
                  <span className="font-editorial text-[19px]">Admin</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="grid h-9 w-9 place-items-center rounded-full border border-[var(--line)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium cursor-pointer ${
                        active
                          ? "bg-[var(--stage)] text-white"
                          : "text-[var(--ink-2)] hover:bg-[var(--surface-subtle)]"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4" />
                        {item.label}
                      </span>
                      {item.badge && item.badge > 0 ? (
                        <span className="font-data text-[11px]">{item.badge}</span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 bg-[var(--canvas)]/96 border-b border-[var(--line)] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open administration menu"
              className="lg:hidden grid h-10 w-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="text-[13.5px] font-medium text-[var(--ink-muted)] truncate">
              Administration <span aria-hidden="true">/</span>{" "}
              <span className="text-[var(--ink)]">{TAB_LABELS[tab]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="/api/admin/backup"
              className="btn-secondary !min-h-9 !py-1.5 !px-3.5 !text-[12.5px]"
            >
              <DatabaseBackup className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Backup DB</span>
            </a>
            <AppLink to="/" className="btn-secondary !min-h-9 !py-1.5 !px-3.5 !text-[12.5px]">
              Live Site
              <ArrowUpRight className="h-3.5 w-3.5" />
            </AppLink>
          </div>
        </header>

        <main id="main-content" className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-[1200px] w-full">
          {tab === "overview" && (
            <div className="space-y-8">
              <div className="space-y-1">
                <p className="text-[13px] font-medium text-[var(--brass)]">Conservatory Operations</p>
                <h1 className="font-editorial text-[34px] leading-none text-[var(--ink)]">
                  Overview
                </h1>
              </div>

              <QueryStateGuard
                isLoading={overviewQ.isLoading}
                isError={overviewQ.isError}
                onRetry={() => void overviewQ.refetch()}
                label="dashboard metrics"
              >
                {metrics && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-1">
                      <div className="text-[12.5px] text-[var(--ink-muted)]">Verified Revenue (NGN)</div>
                      <div className="font-data text-[24px] font-medium text-[var(--ink)]">
                        {formatMoney(metrics.revenueNgn, "NGN")}
                      </div>
                      <div className="font-data text-[12px] text-[var(--ink-muted)]">
                        + {formatMoney(metrics.revenueUsd, "USD")} USD
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-1">
                      <div className="text-[12.5px] text-[var(--ink-muted)]">Confirmed Enrolments</div>
                      <div className="font-data text-[24px] font-medium text-[var(--ink)]">
                        {metrics.confirmedEnrolments}
                      </div>
                      <div className="text-[12px] text-[var(--ink-muted)]">
                        {metrics.unpaidRegistrations} awaiting payment
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-1">
                      <div className="text-[12.5px] text-[var(--ink-muted)]">Paid Store Orders</div>
                      <div className="font-data text-[24px] font-medium text-[var(--ink)]">
                        {metrics.paidOrders}
                      </div>
                      <div className="text-[12px] text-[var(--ink-muted)]">
                        {metrics.lowStockProducts} low-stock items
                      </div>
                    </div>
                    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-1">
                      <div className="text-[12.5px] text-[var(--ink-muted)]">Active Faculty</div>
                      <div className="font-data text-[24px] font-medium text-[var(--ink)]">
                        {metrics.approvedTeachers}
                      </div>
                      <div className="text-[12px] text-[var(--ink-muted)]">
                        {metrics.pendingApplications} pending applications ·{" "}
                        {metrics.unreadEnquiries} unread enquiries
                      </div>
                    </div>
                  </div>
                )}
              </QueryStateGuard>

              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-editorial text-[26px] text-[var(--ink)]">Recent Activity</h2>
                  <SubTabBar
                    value={overviewFeed}
                    onChange={setOverviewFeed}
                    label="Recent activity feed"
                    items={[
                      { id: "enrolments", label: "Enrolments" },
                      { id: "orders", label: "Store Orders" },
                    ]}
                  />
                </div>

                {overviewFeed === "enrolments" ? (
                  <QueryStateGuard
                    isLoading={registrationsQ.isLoading}
                    isError={registrationsQ.isError}
                    onRetry={() => void registrationsQ.refetch()}
                    label="recent enrolments"
                  >
                    <div className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
                      {(registrationsQ.data?.registrations ?? []).slice(0, 6).length === 0 ? (
                        <div className="p-10 text-center text-[14px] text-[var(--ink-muted)]">
                          No student enrolments recorded yet.
                        </div>
                      ) : (
                        (registrationsQ.data?.registrations ?? []).slice(0, 6).map((r) => (
                          <div
                            key={r.id}
                            className="p-4 px-5 flex flex-wrap items-center justify-between gap-3 text-[13.5px]"
                          >
                            <div>
                              <div className="font-medium text-[var(--ink)]">{r.fullName}</div>
                              <div className="text-[12.5px] text-[var(--ink-muted)] capitalize">
                                {r.instrument} · {r.tier} · {r.email}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-data font-medium text-[var(--ink)]">
                                {formatMoney(r.amount, r.currency as Currency)}
                              </span>
                              <StatusPill value={r.paymentStatus} />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </QueryStateGuard>
                ) : (
                  <QueryStateGuard
                    isLoading={ordersQ.isLoading}
                    isError={ordersQ.isError}
                    onRetry={() => void ordersQ.refetch()}
                    label="recent store orders"
                  >
                    <div className="divide-y divide-[var(--line)] rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
                      {(ordersQ.data?.orders ?? []).slice(0, 6).length === 0 ? (
                        <div className="p-10 text-center text-[14px] text-[var(--ink-muted)]">
                          No store orders placed yet.
                        </div>
                      ) : (
                        (ordersQ.data?.orders ?? []).slice(0, 6).map((o) => (
                          <div
                            key={o.id}
                            className="p-4 px-5 flex flex-wrap items-center justify-between gap-3 text-[13.5px]"
                          >
                            <div>
                              <div className="font-medium text-[var(--ink)]">{o.customerName}</div>
                              <div className="text-[12.5px] text-[var(--ink-muted)]">
                                {o.reference} · {o.city}, {o.country}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <span className="font-data font-medium text-[var(--ink)]">
                                {formatMoney(o.total, o.currency as Currency)}
                              </span>
                              <StatusPill value={o.orderStatus} />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </QueryStateGuard>
                )}
              </section>
            </div>
          )}

          {tab === "academy" && (
            <AcademyAdminSection
              programmes={programmesQ.data?.programmes ?? []}
              programmesLoading={programmesQ.isLoading}
              programmesError={programmesQ.isError}
              registrations={registrationsQ.data?.registrations ?? []}
              registrationsLoading={registrationsQ.isLoading}
              registrationsError={registrationsQ.isError}
              teachers={teachersQ.data?.teachers ?? []}
              onChanged={refreshAll}
              onRetry={refreshAll}
            />
          )}

          {tab === "store" && (
            <StoreAdminSection
              products={productsQ.data?.products ?? []}
              productsLoading={productsQ.isLoading}
              productsError={productsQ.isError}
              orders={ordersQ.data?.orders ?? []}
              ordersLoading={ordersQ.isLoading}
              ordersError={ordersQ.isError}
              onChanged={refreshAll}
              onRetry={refreshAll}
            />
          )}

          {tab === "recruitment" && (
            <RecruitmentAdminSection
              applications={applicationsQ.data?.applications ?? []}
              applicationsLoading={applicationsQ.isLoading}
              applicationsError={applicationsQ.isError}
              teachers={teachersQ.data?.teachers ?? []}
              teachersLoading={teachersQ.isLoading}
              teachersError={teachersQ.isError}
              onChanged={refreshAll}
              onRetry={refreshAll}
            />
          )}

          {tab === "payments" && (
            <PaymentsAdminSection
              payments={paymentsQ.data?.payments ?? []}
              paymentsLoading={paymentsQ.isLoading}
              paymentsError={paymentsQ.isError}
              emails={emailsQ.data?.emails ?? []}
              emailsLoading={emailsQ.isLoading}
              emailsError={emailsQ.isError}
              onRetry={refreshAll}
            />
          )}

          {tab === "general" && (
            <div className="space-y-6">
            <GeneralAdminSection
              settings={settingsQ.data?.settings ?? {}}
              settingsLoading={settingsQ.isLoading}
              settingsError={settingsQ.isError}
              faqs={faqsQ.data?.faqs ?? []}
              faqsLoading={faqsQ.isLoading}
              faqsError={faqsQ.isError}
              enquiries={enquiriesQ.data?.enquiries ?? []}
              enquiriesLoading={enquiriesQ.isLoading}
              enquiriesError={enquiriesQ.isError}
              onChanged={refreshAll}
              onRetry={refreshAll}
            />
            <ChangePasswordCard />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
