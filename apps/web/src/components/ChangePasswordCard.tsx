import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api.ts";

export function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password changed. Other devices have been signed out.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not change your password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-3.5">
      <h2 className="font-editorial text-[24px] leading-none text-[var(--ink)]">Password</h2>
      <form onSubmit={(e) => void submit(e)} className="space-y-3 max-w-sm">
        <label className="block space-y-1.5">
          <span className="block text-[13px] font-medium text-[var(--ink)]">Current password</span>
          <input
            required
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="conservatory-input"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="block text-[13px] font-medium text-[var(--ink)]">
            New password (at least 12 characters)
          </span>
          <input
            required
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="conservatory-input"
          />
        </label>
        {error && (
          <p role="alert" className="text-[13px] text-[var(--status-danger)]">
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className="btn-secondary">
          {saving ? "Saving…" : "Change password"}
        </button>
      </form>
    </section>
  );
}
