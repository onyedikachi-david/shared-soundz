import { useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { BRAND } from "@shared-soundz/core";
import { IconSwap } from "@/components/StudioPrimitives.tsx";
import { apiFetch, type UserDto } from "@/lib/api.ts";
import { homeFor, useApp } from "@/lib/context.tsx";
import { detectTimezone } from "@/lib/schedule.ts";

export function LoginPage() {
  const { navigate, refetchUser, bootstrap } = useApp();
  const [query] = useState(() => new URLSearchParams(window.location.search));
  const [mode, setMode] = useState<"login" | "register">(
    query.get("mode") === "register" ? "register" : "login",
  );
  const [teaches, setTeaches] = useState(query.get("as") === "teacher");
  // Only ever back to a page of this site
  const next = /^\/(?![/\\])/.test(query.get("next") ?? "") ? query.get("next")! : "";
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
        mode === "login" ? { email, password } : {
              name,
              email,
              password,
              phone,
              country,
              timezone: detectTimezone(),
              role: teaches ? "teacher" : "student",
            };

      const res = await apiFetch<{ user: UserDto }>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      refetchUser();
      toast.success(`Welcome${mode === "login" ? " back" : ""}, ${res.user.name}.`);
      const { role } = res.user;
      if (role === "student" && next) navigate(next);
      else if (role === "student" && isRegister) navigate("/academy/register");
      else navigate(homeFor(role));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tone-pear flex flex-col min-h-[calc(100svh-64px)] bg-[var(--pear)]">
      <div className="wrap-page flex-1 grid lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] gap-8 lg:gap-16 items-center py-10 lg:py-14">
        <div className="space-y-5">
          <h1 className="h-name max-w-[9ch]">{isRegister ? "Take a seat" : "Welcome back"}</h1>
          <p className="max-w-[34ch] text-[19px] font-medium leading-snug">
            {isRegister
              ? teaches
                ? "Set your own times, meet your students online and withdraw your pay each month."
                : "Choose a teacher and times next. Parents can book for a child."
              : "Your lessons, your link to join and your orders are where you left them."}
          </p>
        </div>

        <div className="paper tone-card px-6 py-10 sm:p-12">
          <div className="w-full max-w-[420px] mx-auto space-y-6">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-3"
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
                className="pick !px-3 whitespace-nowrap"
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
                className="pick !px-3 whitespace-nowrap"
              >
                Create account
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/25 px-3.5 py-2.5 text-[15px] text-[var(--status-danger)]"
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
                <div role="radiogroup" aria-label="I want to" className="grid grid-cols-2 gap-3">
                  {[false, true].map((teach) => (
                    <button
                      key={String(teach)}
                      type="button"
                      role="radio"
                      aria-checked={teaches === teach}
                      onClick={() => setTeaches(teach)}
                      className="pick !px-3"
                    >
                      {teach ? "I teach" : "I want lessons"}
                    </button>
                  ))}
                </div>
              )}

              {isRegister && (
                <label className="block space-y-1.5">
                  <span className="block text-[14.5px] font-medium text-[var(--ink)]">Full name</span>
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
                <span className="block text-[14.5px] font-medium text-[var(--ink)]">Email</span>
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
                    className="block text-[14.5px] font-medium text-[var(--ink)]"
                  >
                    Password
                  </label>
                  {!isRegister && (
                    <button
                      type="button"
                      onClick={() => setShowResetHelp((v) => !v)}
                      className="text-[14px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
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
                <div className="rounded-xl border border-[var(--line)] bg-[var(--canvas)] p-3.5 text-[14.5px] text-[var(--ink-2)] space-y-1.5">
                  <div className="font-medium text-[var(--ink)]">Need to reset your password?</div>
                  <p className="text-[var(--ink-muted)] leading-relaxed">
                    Email us from the address you signed up with and we will help you back in.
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
                    <span className="block text-[14.5px] font-medium text-[var(--ink)]">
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
                    <span className="block text-[14.5px] font-medium text-[var(--ink)]">Country</span>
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
      <div className="keystrip" aria-hidden="true">
        {Array.from({ length: 14 }, (_, i) => (
          <i
            key={i}
            className={`${[2, 6].includes(i % 7) || i === 13 ? "" : "sharp"} ${i === (isRegister ? 4 : 2) ? "hot" : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
