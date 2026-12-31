import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  ArrowUp,
  HelpCircle,
  Menu,
  MessageCircle,
  Send,
  ShieldCheck,
  ShoppingBag,
  X,
} from "lucide-react";
import { BRAND } from "@shared-soundz/core";
import { apiFetch } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";
import { AppLink, BrandMark, IconSwap, useFocusTrap } from "./StudioPrimitives.tsx";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const EASE_DRAWER = [0.32, 0.72, 0, 1] as const;

const NAV_LINKS = [
  { label: "Home", to: "/" },
  { label: "About", to: "/about" },
  { label: "Academy", to: "/academy" },
  { label: "Store", to: "/store" },
  { label: "Careers", to: "/careers" },
  { label: "Contact", to: "/contact" },
];

export function Layout({ children }: { children: ReactNode }) {
  const { path, currency, setCurrency, user, cartCount, bootstrap } = useApp();
  const reduced = useReducedMotion();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(mobileOpen, mobileDrawerRef, () => setMobileOpen(false));

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  const cleanPath = (path.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  // Dedicated workspace shells for /admin and /account (each provides its own <main>)
  if (cleanPath === "/admin" || cleanPath === "/account") {
    return <>{children}</>;
  }

  const settings = bootstrap?.settings ?? {};
  const whatsappRaw = (settings.whatsappNumber ?? BRAND.defaultWhatsApp).replace(/[^0-9]/g, "");
  const whatsappUrl = `https://wa.me/${whatsappRaw}?text=${encodeURIComponent(
    "Hello Shared Soundz Musical Consult! I would like to enquire about online lessons or instruments.",
  )}`;

  const isNavActive = (to: string) =>
    to === "/" ? cleanPath === "/" : cleanPath === to || cleanPath.startsWith(`${to}/`);

  const scrollToTop = () => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";
    window.scrollTo({ top: 0, behavior });
  };

  return (
    <div className="min-h-svh flex flex-col bg-[var(--canvas)] text-[var(--ink)]">
      {/* Skip to content link for keyboard & screen-reader users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-[var(--stage)] focus:px-4 focus:py-2.5 focus:text-[13px] focus:font-medium focus:text-[var(--ink-on-dark)]"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 bg-[var(--pear)]">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-16 h-16 grid grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_1fr] items-center gap-4">
          <AppLink
            to="/"
            className="inline-flex items-center gap-2.5 justify-self-start text-left"
          >
            <BrandMark size={28} />
            <span className="font-editorial text-[24px] whitespace-nowrap text-[var(--ink)]">
              Shared Soundz
            </span>
          </AppLink>

          <nav
            aria-label="Main navigation"
            className="hidden lg:flex items-center gap-1"
          >
            {NAV_LINKS.map((item) => {
              const active = isNavActive(item.to);
              return (
                <AppLink
                  key={item.to}
                  to={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`px-3.5 py-2 rounded-full text-[15px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line-strong)]"
                      : "text-[var(--ink)] hover:bg-[var(--surface)]/60 border border-transparent"
                  }`}
                >
                  {item.label}
                </AppLink>
              );
            })}
          </nav>

          <div className="justify-self-end flex items-center gap-2">
            <div className="hidden sm:inline-flex items-center h-10 rounded-full border border-[var(--line)] bg-[var(--surface)] p-1">
              <button
                type="button"
                onClick={() => setCurrency(currency === "NGN" ? "USD" : "NGN")}
                aria-label={`Switch display currency (currently ${currency})`}
                className="h-full px-2.5 rounded-full font-data text-[12px] font-medium text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap cursor-pointer"
              >
                {currency === "NGN" ? "₦ NGN" : "$ USD"}
              </button>
              <span aria-hidden="true" className="h-4 w-px bg-[var(--line)] mx-0.5" />
              <AppLink
                to="/store/cart"
                aria-label={`Shopping bag with ${cartCount} items`}
                className="h-full px-2.5 rounded-full inline-flex items-center gap-1.5 text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors"
              >
                <ShoppingBag className="h-[15px] w-[15px]" strokeWidth={1.75} />
                {cartCount > 0 && (
                  <span className="grid h-[18px] min-w-[18px] px-1 place-items-center rounded-full bg-[var(--accent)] text-[var(--ink-on-dark)] font-data text-[10px] font-medium leading-none">
                    {cartCount}
                  </span>
                )}
              </AppLink>
            </div>

            <AppLink
              to="/store/cart"
              aria-label={`Shopping bag with ${cartCount} items`}
              className="sm:hidden inline-flex items-center justify-center gap-1.5 h-10 min-w-10 px-2.5 rounded-full border border-[var(--line)] bg-[var(--surface)]"
            >
              <ShoppingBag className="h-[15px] w-[15px]" strokeWidth={1.75} />
              {cartCount > 0 && (
                <span className="grid h-[18px] min-w-[18px] px-1 place-items-center rounded-full bg-[var(--accent)] text-[var(--ink-on-dark)] font-data text-[10px] font-medium leading-none">
                  {cartCount}
                </span>
              )}
            </AppLink>

            {user?.role === "admin" ? (
              <AppLink
                to="/admin"
                className="hidden lg:inline-flex items-center gap-1.5 h-10 whitespace-nowrap rounded-full bg-[var(--accent)] text-[var(--ink-on-dark)] px-4 text-[13px] font-medium hover:bg-[var(--accent-hover)] transition-colors"
              >
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                Admin
              </AppLink>
            ) : user ? (
              <AppLink
                to="/account"
                className="hidden lg:inline-flex items-center h-10 whitespace-nowrap rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] px-4 text-[13px] font-medium hover:bg-[var(--surface-subtle)] transition-colors"
              >
                My Studio
              </AppLink>
            ) : (
              <AppLink
                to="/login"
                className="hidden lg:inline-flex items-center h-10 whitespace-nowrap rounded-full bg-[var(--stage)] text-[var(--ink-on-dark)] px-4 text-[13px] font-medium hover:bg-[var(--stage-elevated)] transition-colors"
              >
                Sign in
              </AppLink>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              className="lg:hidden grid h-10 w-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <IconSwap swapKey={mobileOpen ? "close" : "menu"}>
                {mobileOpen ? (
                  <X className="h-[17px] w-[17px]" strokeWidth={1.85} />
                ) : (
                  <Menu className="h-[17px] w-[17px]" strokeWidth={1.85} />
                )}
              </IconSwap>
            </button>
          </div>
        </div>
      </header>

      {/* Accessible Slide-Over Mobile & Tablet Drawer (< lg) */}
      <AnimatePresence initial={false}>
        {mobileOpen && (
          <motion.div
            key="mobile-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            onClick={() => setMobileOpen(false)}
            className="lg:hidden fixed inset-0 z-50 flex justify-end bg-black/45"
            role="dialog"
            aria-modal="true"
            aria-label="Site navigation"
          >
            <motion.div
              ref={mobileDrawerRef}
              tabIndex={-1}
              key="mobile-drawer-panel"
              initial={reduced ? { opacity: 0 } : { x: "100%" }}
              animate={reduced ? { opacity: 1 } : { x: "0%" }}
              exit={
                reduced
                  ? { opacity: 0, transition: { duration: 0.14, ease: EASE_OUT } }
                  : { x: "100%", transition: { duration: 0.18, ease: EASE_OUT } }
              }
              transition={{ duration: 0.26, ease: EASE_DRAWER }}
              onClick={(e) => e.stopPropagation()}
              className="w-[min(360px,88vw)] h-dvh bg-[var(--canvas)] text-[var(--ink)] border-l border-[var(--line)] flex flex-col focus:outline-none"
              style={{ boxShadow: "var(--shadow-sheet)" }}
            >
              <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--line)]">
                <div className="inline-flex items-center gap-2.5">
                  <BrandMark size={26} />
                  <span className="font-editorial text-[18px] text-[var(--ink)]">Shared Soundz</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="grid h-10 w-10 place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] cursor-pointer"
                >
                  <X className="h-[17px] w-[17px]" strokeWidth={1.85} />
                </button>
              </div>

              <nav
                aria-label="Mobile navigation"
                className="flex-1 overflow-y-auto overscroll-contain px-4 py-5 space-y-1"
              >
                {NAV_LINKS.map((item) => {
                  const active = isNavActive(item.to);
                  return (
                    <AppLink
                      key={item.to}
                      to={item.to}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-colors ${
                        active
                          ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line-strong)]"
                          : "text-[var(--ink-2)] hover:bg-[var(--surface-subtle)] border border-transparent"
                      }`}
                    >
                      <span className="font-editorial text-[22px]">{item.label}</span>
                      {active && (
                        <span className="text-[12px] font-medium text-[var(--accent)]">Current</span>
                      )}
                    </AppLink>
                  );
                })}
              </nav>

              <div className="p-5 border-t border-[var(--line)] bg-[var(--surface)] space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[13px] font-medium text-[var(--ink-muted)]">Currency</span>
                  <div
                    role="group"
                    aria-label="Display currency"
                    className="inline-grid grid-cols-2 rounded-full bg-[var(--surface-subtle)] p-1"
                  >
                    {(["NGN", "USD"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-pressed={currency === c}
                        onClick={() => setCurrency(c)}
                        className={`px-3 py-1 rounded-full font-data text-[12px] font-medium transition-colors cursor-pointer ${
                          currency === c
                            ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]"
                            : "text-[var(--ink-muted)]"
                        }`}
                      >
                        {c === "NGN" ? "₦ NGN" : "$ USD"}
                      </button>
                    ))}
                  </div>
                </div>

                <AppLink
                  to="/academy/register"
                  onClick={() => setMobileOpen(false)}
                  className="btn-primary w-full"
                >
                  Enrol in Lessons
                  <ArrowRight className="h-4 w-4" />
                </AppLink>

                <AppLink
                  to={user?.role === "admin" ? "/admin" : user ? "/account" : "/login"}
                  onClick={() => setMobileOpen(false)}
                  className="btn-secondary w-full"
                >
                  {user?.role === "admin"
                    ? "Admin Dashboard"
                    : user
                      ? "My Studio Account"
                      : "Sign in / Create Account"}
                </AppLink>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Page Body */}
      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Footer (with clearance for bottom-right help trigger) */}
      <footer className="bg-[var(--stage)] text-[var(--ink-on-dark)] pt-12 pb-20 md:py-14">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-16 space-y-8">
          <div className="flex flex-wrap items-start justify-between gap-8">
            <div className="space-y-2 max-w-sm">
              <div className="inline-flex items-center gap-2.5">
                <BrandMark size={26} inverted />
                <span className="font-editorial text-[20px] text-[var(--ink-on-dark)]">
                  Shared Soundz Musical Consult
                </span>
              </div>
              <p className="text-[13.5px] text-[var(--ink-on-dark-muted)] leading-relaxed">
                {settings.tagline || BRAND.tagline}.{" "}
                {settings.location || BRAND.defaultLocation}.
              </p>
            </div>

            <nav
              aria-label="Footer navigation"
              className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[14px] font-medium"
            >
              {[
                { label: "Home", to: "/" },
                { label: "About", to: "/about" },
                { label: "Academy", to: "/academy" },
                { label: "Enrol", to: "/academy/register" },
                { label: "Store", to: "/store" },
                { label: "Careers", to: "/careers" },
                { label: "Contact", to: "/contact" },
                {
                  label: user?.role === "admin" ? "Admin" : user ? "My Studio" : "Sign in",
                  to: user?.role === "admin" ? "/admin" : user ? "/account" : "/login",
                },
              ].map((l) => (
                <AppLink
                  key={l.to}
                  to={l.to}
                  className="text-[var(--ink-on-dark)] hover:text-[var(--pear)] underline underline-offset-4 decoration-[var(--ink-on-dark-muted)] hover:decoration-[var(--pear)] transition-colors whitespace-nowrap"
                >
                  {l.label}
                </AppLink>
              ))}
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[var(--ink-on-dark)] hover:text-[var(--pear)] underline underline-offset-4 decoration-[var(--ink-on-dark-muted)] hover:decoration-[var(--pear)] whitespace-nowrap"
              >
                WhatsApp
              </a>
            </nav>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-6 border-t border-[var(--line-dark)] text-[13px] text-[var(--ink-on-dark-muted)]">
            <span>© {new Date().getFullYear()} Shared Soundz Musical Consult</span>
            <div className="flex items-center gap-5">
              <a
                href={`mailto:${settings.businessEmail || BRAND.defaultEmail}`}
                className="hover:text-[var(--pear)] transition-colors"
              >
                {settings.businessEmail || BRAND.defaultEmail}
              </a>
              <button
                type="button"
                onClick={scrollToTop}
                className="inline-flex items-center gap-1.5 text-[var(--ink-on-dark)] hover:text-[var(--pear)] transition-colors cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
                Back to top
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Compact, Non-Occluding Help & Concierge Trigger */}
      <FloatingSupport whatsappUrl={whatsappUrl} waitForScroll={cleanPath === "/"} />
    </div>
  );
}

interface ChatMsg {
  role: "assistant" | "user";
  text: string;
  links?: Array<{ label: string; to: string }>;
}

function FloatingSupport({
  whatsappUrl,
  waitForScroll,
}: {
  whatsappUrl: string;
  /** Stay out of the way of the homepage piano until the visitor scrolls past it. */
  waitForScroll: boolean;
}) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!waitForScroll) return;
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [waitForScroll]);

  const { navigate } = useApp();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(open, dialogRef, () => setOpen(false));

  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      text: "Hello! Ask me about piano or violin tuition, instruments in stock, delivery timelines, or teaching roles.",
      links: [
        { label: "Academy", to: "/academy" },
        { label: "Store", to: "/store" },
        { label: "Careers", to: "/careers" },
      ],
    },
  ]);

  const sendMessage = async (textOverride?: string) => {
    const q = (textOverride ?? input).trim();
    if (!q || loading) return;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);
    try {
      const reply = await apiFetch<{
        answer: string;
        suggestedLinks: Array<{ label: string; to: string }>;
      }>("/api/assistant/chat", {
        method: "POST",
        body: JSON.stringify({ message: q }),
      });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: reply.answer, links: reply.suggestedLinks },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "Unable to reach our knowledge base right now. Please message us on WhatsApp or visit Contact.",
          links: [{ label: "Contact", to: "/contact" }],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      hidden={waitForScroll && !scrolled && !open}
      className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2.5 [&[hidden]]:hidden"
    >
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Shared Soundz Conservatory Desk"
            key="concierge-popover"
            style={{ transformOrigin: "bottom right", boxShadow: "var(--shadow-popover)" }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }
                : { opacity: 0, y: 6, scale: 0.96, transition: { duration: 0.14, ease: EASE_OUT } }
            }
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-[min(368px,calc(100vw-2rem))] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] overflow-hidden flex flex-col max-h-[520px] focus:outline-none"
          >
            <div className="bg-[var(--stage)] text-[var(--ink-on-dark)] px-4 py-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-[14px] font-medium leading-tight">Conservatory Desk</div>
                <div className="text-[12px] text-[var(--ink-on-dark-muted)]">
                  Tuition, instruments &amp; admissions
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-2.5 py-1 text-[11.5px] font-medium text-[var(--champagne)] hover:bg-white/10 transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close conservatory desk"
                  className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              aria-live="polite"
              aria-relevant="additions"
              className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 text-[13.5px] bg-[var(--canvas)]"
            >
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-3.5 py-2.5 whitespace-pre-line leading-relaxed ${
                      m.role === "user"
                        ? "bg-[var(--accent)] text-[var(--ink-on-dark)]"
                        : "bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)]"
                    }`}
                  >
                    {m.text}
                  </div>
                  {m.links && m.links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {m.links.map((l) => (
                        <button
                          key={l.to}
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            navigate(l.to);
                          }}
                          className="rounded-full border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                        >
                          {l.label} →
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="inline-flex items-center gap-2 text-[12px] text-[var(--ink-muted)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-pulse" />
                  Checking records…
                </div>
              )}
            </div>

            <div className="px-3 py-2 flex flex-wrap gap-1.5 bg-[var(--canvas)] border-t border-[var(--line)]">
              {["Piano fees?", "Violin lessons?", "Shipping costs?", "How to teach?"].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void sendMessage(chip)}
                  className="rounded-full bg-[var(--surface)] border border-[var(--line)] px-2.5 py-1 text-[11.5px] text-[var(--ink-2)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
              className="border-t border-[var(--line)] p-2.5 flex items-center gap-2 bg-[var(--surface)]"
            >
              <label htmlFor="concierge-input" className="sr-only">
                Ask about tuition, pianos, or delivery
              </label>
              <input
                id="concierge-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about tuition, instruments, delivery…"
                className="conservatory-input !py-2 !text-[13px]"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[var(--ink-on-dark)] hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Compact Help Pill (never collides with page CTAs or footer controls) */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close Conservatory Desk" : "Open Conservatory Desk"}
        aria-expanded={open}
        className="inline-flex items-center gap-2 h-11 rounded-full bg-[var(--stage)] text-[var(--ink-on-dark)] px-4 text-[13px] font-medium border border-white/12 hover:bg-[var(--stage-elevated)] transition-colors cursor-pointer"
        style={{ boxShadow: "var(--shadow-popover)" }}
      >
        <HelpCircle className="h-4 w-4 text-[var(--champagne)]" strokeWidth={1.9} />
        <span>{open ? "Close" : "Help"}</span>
      </button>
    </div>
  );
}
