import { useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api.ts";
import { useApp } from "@/lib/context.tsx";

const PENDING_TOKEN_KEY = "ssmc_verify_token";

/** Keeps the emailed token across a sign-in, since it only works for the signed-in owner. */
export function rememberVerificationToken() {
  const url = new URL(window.location.href);
  const token = url.searchParams.get("verify");
  if (!token) return;
  sessionStorage.setItem(PENDING_TOKEN_KEY, token);
  url.searchParams.delete("verify");
  window.history.replaceState({}, "", url.pathname + url.search);
}

export function VerifyEmailBanner() {
  const { user, refetchUser } = useApp();
  const qc = useQueryClient();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const attempted = useRef(false);

  useEffect(() => {
    const token = sessionStorage.getItem(PENDING_TOKEN_KEY);
    if (!user || !token || attempted.current) return;
    attempted.current = true;
    sessionStorage.removeItem(PENDING_TOKEN_KEY);
    apiFetch("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) })
      .then(() => {
        toast.success("Email confirmed.");
        refetchUser();
        void qc.invalidateQueries({ queryKey: ["account-overview"] });
      })
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : "Could not confirm your email.");
      });
  }, [user, refetchUser, qc]);

  if (!user || user.emailVerified) return null;

  const send = async () => {
    setSending(true);
    try {
      await apiFetch("/api/auth/send-verification", { method: "POST" });
      setSent(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the email.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--brass)]/30 bg-[var(--brass-soft)] p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-start gap-3 max-w-2xl">
        <MailCheck className="h-5 w-5 shrink-0 mt-0.5 text-[var(--brass)]" />
        <div className="space-y-1">
          <h2 className="text-[15px] font-medium text-[var(--ink)]">Confirm your email address</h2>
          <p className="text-[13.5px] text-[var(--ink-2)] leading-relaxed" aria-live="polite">
            {sent
              ? `We sent a link to ${user.email}. Open it in this browser within 24 hours.`
              : "If you enrolled or ordered before creating this account, confirm your email to see those records here."}
          </p>
        </div>
      </div>
      <button
        type="button"
        disabled={sending}
        onClick={() => void send()}
        className="btn-secondary"
      >
        {sending ? "Sending…" : sent ? "Send again" : "Send confirmation link"}
      </button>
    </section>
  );
}
