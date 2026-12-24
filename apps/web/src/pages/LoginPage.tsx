import { useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@shared-soundz/core";
import { BrandMark, ConservatoryImage, IconSwap } from "@/components/StudioPrimitives.tsx";
import { apiFetch, type UserDto } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";

export function LoginPage() {
  const { navigate, refetchUser, bootstrap } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showResetHelp, setShowResetHelp] = useState(false);

  const supportEmail = bootstrap?.settings?.businessEmail || BRAND.defaultEmail;
  const isRegister = mode === "register";

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setErrorMsg(null);
    setShowResetHelp(false);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      switchMode(isRegister ? "login" : "register");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login" ? { email, password } : { name, email, password, phone, country };

      const res = await apiFetch<{ user: UserDto }>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      refetchUser();
      toast.success(`Welcome${mode === "login" ? " back" : ""}, ${res.user.name}.`);
      navigate(res.user.role === "admin" ? "/admin" : "/account");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[920px] px-4 sm:px-6 lg:px-10 py-10 md:py-16">
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Conservatory Panel (uses <p>, never <h2> before the primary <h1>) */}
        <div className="hidden lg:flex lg:col-span-5 relative bg-[var(--stage)] text-[var(--ink-on-dark)] flex-col justify-between p-8 min-h-[520px]">
          <ConservatoryImage
            src="/images/hero-conservatory.jpg"
            alt=""
            aria-hidden="true"
            loading="eager"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[var(--stage)] via-[var(--stage)]/65 to-[var(--stage)]/35"
          />

          <div className="relative z-10 flex items-center gap-2.5">
            <BrandMark inverted size={26} />
            <span className="text-[12.5px] font-medium text-[var(--champagne)]">
              Student &amp; Faculty Portal
            </span>
          </div>

          <div className="relative z-10 space-y-4">
            <p className="font-editorial text-[34px] leading-[1.08] text-white">
              Your studio, wherever you practise.
            </p>
            <p className="text-[14px] leading-relaxed text-[var(--ink-on-dark-muted)] max-w-[30ch]">
              Access your 12-week lesson timetable, private Google Meet rooms, and instrument order
              status in one place.
            </p>
          </div>
        </div>

        {/* Right Auth Column */}
        <div className="lg:col-span-7 px-6 py-9 sm:px-10 sm:py-11 flex items-center justify-center">
          <div className="w-full max-w-[384px] space-y-6">
            <div className="space-y-1.5">
              <h1 className="font-editorial text-[34px] leading-[1.1] text-[var(--ink)]">
                {isRegister ? "Create account" : "Welcome back"}
              </h1>
              <p className="text-[14px] text-[var(--ink-muted)]">
                {isRegister
                  ? "Set up your student or store account to track lessons and orders."
                  : "Sign in to access your enrolments, orders, or dashboard."}
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 rounded-full bg-[var(--surface-subtle)] p-1 border border-[var(--line)]"
            >
              <button
                id="auth-tab-login"
                type="button"
                role="tab"
                aria-selected={!isRegister}
                aria-controls="auth-panel"
                tabIndex={!isRegister ? 0 : -1}
                onKeyDown={handleTabKeyDown}
                onClick={() => switchMode("login")}
                className={`rounded-full py-2 text-[13px] font-medium transition-colors cursor-pointer ${
                  !isRegister
                    ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent"
                }`}
              >
                Sign in
              </button>
              <button
                id="auth-tab-register"
                type="button"
                role="tab"
                aria-selected={isRegister}
                aria-controls="auth-panel"
                tabIndex={isRegister ? 0 : -1}
                onKeyDown={handleTabKeyDown}
                onClick={() => switchMode("register")}
                className={`rounded-full py-2 text-[13px] font-medium transition-colors cursor-pointer ${
                  isRegister
                    ? "bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)] border border-transparent"
                }`}
              >
                Create account
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/25 px-3.5 py-2.5 text-[13.5px] text-[var(--status-danger)]"
              >
                {errorMsg}
              </div>
            )}

            <form
              id="auth-panel"
              role="tabpanel"
              aria-labelledby={isRegister ? "auth-tab-register" : "auth-tab-login"}
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4"
            >
              {isRegister && (
                <label className="block space-y-1.5">
                  <span className="block text-[13px] font-medium text-[var(--ink)]">Full name</span>
                  <input
                    required
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Adaeze Okafor"
                    className="conservatory-input"
                  />
                </label>
              )}

              <label className="block space-y-1.5">
                <span className="block text-[13px] font-medium text-[var(--ink)]">Email</span>
                <input
                  required
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="conservatory-input"
                />
              </label>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="auth-password"
                    className="block text-[13px] font-medium text-[var(--ink)]"
                  >
                    Password
                  </label>
                  {!isRegister && (
                    <button
                      type="button"
                      onClick={() => setShowResetHelp((v) => !v)}
                      className="text-[12.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    required
                    type={showPassword ? "text" : "password"}
                    autoComplete={isRegister ? "new-password" : "current-password"}
                    minLength={isRegister ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isRegister ? "Minimum 8 characters" : "Enter your password"}
                    className="conservatory-input !pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 grid h-8 w-8 place-items-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                  >
                    <IconSwap swapKey={showPassword ? "hide" : "show"}>
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </IconSwap>
                  </button>
                </div>
              </div>

              {showResetHelp && !isRegister && (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3.5 text-[13px] text-[var(--ink-2)] space-y-1.5">
                  <div className="font-medium text-[var(--ink)]">Need to reset your password?</div>
                  <p className="text-[var(--ink-muted)] leading-relaxed">
                    Email our conservatory office from your registered address and we will issue a
                    verified reset link.
                  </p>
                  <a
                    href={`mailto:${supportEmail}?subject=${encodeURIComponent(
                      "Password Reset Request — Shared Soundz",
                    )}`}
                    className="inline-block font-medium text-[var(--accent)] hover:underline"
                  >
                    Email {supportEmail} →
                  </a>
                </div>
              )}

              {isRegister && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1.5">
                    <span className="block text-[13px] font-medium text-[var(--ink)]">
                      Phone <span className="text-[var(--ink-muted)] font-normal">(optional)</span>
                    </span>
                    <input
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+234…"
                      className="conservatory-input"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="block text-[13px] font-medium text-[var(--ink)]">Country</span>
                    <input
                      autoComplete="country-name"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="Nigeria, UK, USA…"
                      className="conservatory-input"
                    />
                  </label>
                </div>
              )}

              <div className="pt-1">
                <button type="submit" disabled={loading} className="btn-primary w-full">
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{isRegister ? "Creating account…" : "Signing in…"}</span>
                    </>
                  ) : (
                    <>
                      <span>{isRegister ? "Create Account" : "Sign In"}</span>
                      <ArrowRight className="h-4 w-4" strokeWidth={2} />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
