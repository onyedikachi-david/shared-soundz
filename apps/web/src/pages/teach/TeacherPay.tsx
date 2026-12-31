import { useState } from "react";
import { formatMoney } from "@shared-soundz/core";
import { formatInstant } from "@/lib/schedule.ts";
import {
  currentMonth,
  lessonCount,
  monthName,
  opensOn,
  splitStatements,
  type StatementDto,
} from "@/lib/teaching.ts";
import { useTeacherAction, type TeacherMe } from "./shared.ts";

export function TeacherPay({ me, onChanged }: { me: TeacherMe; onChanged: () => Promise<unknown> }) {
  const [busy, run] = useTeacherAction(onChanged);
  const { due, withdrawn } = splitStatements(me.statements);
  const hasBank = Boolean(me.profile.accountNumber);

  const withdraw = (s: StatementDto) => {
    if (!hasBank) {
      document.getElementById("bank-name")?.focus();
      return;
    }
    void run(
      "POST",
      "/withdraw",
      { month: s.month, currency: s.currency },
      `Withdrawal sent for ${monthName(s.month)}.`,
    );
  };

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] items-start">
      <div className="min-w-0 space-y-12">
        <section className="space-y-5">
          <h2 className="h-block">Your pay by month</h2>
          {due.length === 0 ? (
            <p className="text-[18px] max-w-[48ch]">
              {withdrawn.length > 0
                ? "Everything so far is withdrawn."
                : "Your pay shows here once a family books you."}
            </p>
          ) : (
            <div className="card">
              <table className="rows rows--stack">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Confirmed</th>
                    <th scope="col" className="num">
                      You get
                    </th>
                    <th scope="col">Withdraw</th>
                  </tr>
                </thead>
                <tbody>
                  {due.map((s) => (
                    <tr key={s.month + s.currency}>
                      <td className="text-[18px] font-semibold">{monthName(s.month)}</td>
                      <td className="max-sm:order-3">
                        {s.taught} of {lessonCount(s.lessons)}
                      </td>
                      <td className="num text-[20px] font-bold">{formatMoney(s.net, s.currency)}</td>
                      <td className="wide max-sm:order-4">
                        {s.status === "ready" || s.status === "failed" ? (
                          <div className="space-y-2">
                            {s.status === "failed" && (
                              <p className="text-[15px] text-[var(--status-danger)]">
                                The last try did not go through. {s.payout?.note}
                              </p>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => withdraw(s)}
                              className="btn-primary"
                            >
                              {hasBank ? "Withdraw" : "Add bank details"}
                            </button>
                          </div>
                        ) : s.status === "unticked" ? (
                          <span>
                            {lessonCount(s.lessons - s.taught)} still to be confirmed
                          </span>
                        ) : (
                          <span>From {opensOn(s.month)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[16px] max-w-[60ch]">
            The school keeps {me.platformPercent}% of new bookings. The amounts above are what you get.
            {due.some((s) => s.month > currentMonth()) && " Later months can change if a lesson moves."}
          </p>
        </section>

        {withdrawn.length > 0 && (
          <section className="space-y-5">
            <h2 className="h-block">Withdrawn</h2>
            <ul className="card divide-y divide-[var(--line)] px-6">
              {withdrawn.map((s) => (
                <li
                  key={s.month + s.currency}
                  className="py-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1"
                >
                  <div>
                    <p className="text-[18px] font-semibold">{monthName(s.month)}</p>
                    <p className="text-[15px]">
                      {s.status === "paid"
                        ? `Paid ${formatInstant(s.payout!.updatedAt, me.profile.timezone)}`
                        : "On its way. We will email you when it is sent."}{" "}
                      Reference {s.payout!.reference}
                    </p>
                  </div>
                  <p className="text-[20px] font-bold tabular-nums">{formatMoney(s.net, s.currency)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <BankForm me={me} onChanged={onChanged} />
    </div>
  );
}

function BankForm({ me, onChanged }: { me: TeacherMe; onChanged: () => Promise<unknown> }) {
  const [busy, run] = useTeacherAction(onChanged);
  const { profile } = me;
  const [bankName, setBankName] = useState(profile.bankName);
  const [accountNumber, setAccountNumber] = useState(profile.accountNumber);
  const [accountName, setAccountName] = useState(profile.accountName);
  const changed =
    bankName !== profile.bankName ||
    accountNumber !== profile.accountNumber ||
    accountName !== profile.accountName;

  return (
    <form
      className="card p-6 space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        void run("PUT", "/bank", { bankName, accountNumber, accountName }, "Bank details saved.");
      }}
    >
      <h2 className="text-[22px] font-bold">Where we send your pay</h2>
      <label className="block space-y-1.5">
        <span className="block font-medium">Bank</span>
        <input
          id="bank-name"
          required
          minLength={2}
          maxLength={100}
          value={bankName}
          onChange={(e) => setBankName(e.target.value)}
          className="conservatory-input"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="block font-medium">Account number</span>
        <input
          required
          inputMode="numeric"
          pattern="[0-9A-Za-z ]{6,40}"
          title="At least 6 letters or numbers"
          value={accountNumber}
          onChange={(e) => setAccountNumber(e.target.value)}
          className="conservatory-input tabular-nums"
        />
      </label>
      <label className="block space-y-1.5">
        <span className="block font-medium">Name on the account</span>
        <input
          required
          minLength={2}
          maxLength={120}
          value={accountName}
          onChange={(e) => setAccountName(e.target.value)}
          className="conservatory-input"
        />
      </label>
      <button type="submit" disabled={busy || !changed} className="btn-primary w-full">
        {busy ? "Saving…" : changed || !profile.accountNumber ? "Save bank details" : "Saved"}
      </button>
    </form>
  );
}
