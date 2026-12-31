import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { formatMoney, type Currency } from "@shared-soundz/core";
import { apiFetch } from "@/lib/api.ts";
import { currentMonth, lessonCount, monthName, type StatementDto } from "@/lib/teaching.ts";
import { QueryStateGuard, type AdminTeacherDto } from "./AdminShared.tsx";

interface MoneyDto {
  statements: StatementDto[];
  owedToTeachers: Partial<Record<Currency, number>>;
  platformPercent: number;
  sendsWithBachs: boolean;
  income: Array<{ month: string; currency: Currency; courses: number; store: number }>;
}

const STATUS: Record<StatementDto["status"], string> = {
  open: "Month not over",
  unticked: "Lessons not confirmed",
  ready: "Can withdraw",
  requested: "To pay",
  processing: "Being sent",
  paid: "Paid",
  failed: "Did not go through",
};

export function MoneyOverview({
  teachers,
  onChanged,
}: {
  teachers: AdminTeacherDto[];
  onChanged: () => void;
}) {
  const moneyQ = useQuery({
    queryKey: ["admin-money"],
    queryFn: () => apiFetch<MoneyDto>("/api/admin/money"),
  });
  const nameOf = (id: string) => teachers.find((t) => t.id === id)?.fullName ?? "Teacher";
  const data = moneyQ.data;
  // Months still to come only repeat what is already booked
  const started = data?.statements.filter((s) => s.month <= currentMonth()) ?? [];
  const toPay = data?.statements.filter((s) => s.status === "requested") ?? [];
  const onTheWay = data?.statements.filter((s) => s.status === "processing").length ?? 0;

  return (
    <QueryStateGuard
      isLoading={moneyQ.isLoading}
      isError={moneyQ.isError}
      onRetry={() => void moneyQ.refetch()}
      label="your income"
    >
      {data && (
        <div className="space-y-12">
          <section className="space-y-4">
            <h2 className="h-block">Withdrawals to pay</h2>
            {toPay.length === 0 ? (
              <p className="text-[17px]">
                {data.sendsWithBachs
                  ? "Nothing needs you. Bachs pays teachers from your naira balance when they withdraw."
                  : "Nothing to pay right now."}
              </p>
            ) : (
              <ul className="card divide-y divide-[var(--line)]">
                {toPay.map((s) => (
                  <Withdrawal
                    key={s.payout!.id}
                    statement={s}
                    name={nameOf(s.teacherId)}
                    canSend={data.sendsWithBachs && s.currency === "NGN" && s.payout!.bankCode !== ""}
                    onChanged={onChanged}
                  />
                ))}
              </ul>
            )}
            {onTheWay > 0 && (
              <p className="text-[17px]">
                {onTheWay} more {onTheWay === 1 ? "is" : "are"} on the way to the bank.
              </p>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="h-block">Taking your money out</h2>
            <p className="max-w-[60ch] text-[17px]">
              Your money is in Bachs, under Balances.{" "}
              {data.owedToTeachers.NGN ? (
                <>
                  Leave at least <strong>{formatMoney(data.owedToTeachers.NGN, "NGN")}</strong> there for
                  teachers, plus ₦50 for each withdrawal they make. You can take out the rest.
                </>
              ) : (
                "No teacher is owed naira right now."
              )}{" "}
              {data.owedToTeachers.USD ? (
                <>
                  You also owe teachers <strong>{formatMoney(data.owedToTeachers.USD, "USD")}</strong>, which
                  you pay by hand.
                </>
              ) : null}
            </p>
          </section>

          <PercentForm key={data.platformPercent} percent={data.platformPercent} onChanged={onChanged} />

          <section className="space-y-4">
            <h2 className="h-block">Money in</h2>
            {data.income.length === 0 ? (
              <p className="text-[17px]">Paid courses and orders show here.</p>
            ) : (
              <div className="card overflow-x-auto">
                <table className="rows">
                  <thead>
                    <tr>
                      <th scope="col">Month paid</th>
                      <th scope="col" className="num">Courses</th>
                      <th scope="col" className="num">Store</th>
                      <th scope="col" className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.income.map((r) => (
                      <tr key={r.month + r.currency}>
                        <td className="font-semibold whitespace-nowrap">{monthName(r.month)}</td>
                        <td className="num">{formatMoney(r.courses, r.currency)}</td>
                        <td className="num">{formatMoney(r.store, r.currency)}</td>
                        <td className="num font-semibold">
                          {formatMoney(r.courses + r.store, r.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="h-block">Teacher pay by lesson month</h2>
            {started.length === 0 ? (
              <p className="text-[17px]">Booked lessons show here, month by month.</p>
            ) : (
              <div className="card overflow-x-auto">
                <table className="rows">
                  <thead>
                    <tr>
                      <th scope="col">Teacher</th>
                      <th scope="col">Lessons confirmed</th>
                      <th scope="col" className="num">Course fees</th>
                      <th scope="col" className="num">Teacher gets</th>
                      <th scope="col" className="num">School keeps</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {started.map((s) => (
                      <tr key={s.teacherId + s.month + s.currency}>
                        <td>
                          <span className="block font-semibold whitespace-nowrap">
                            {nameOf(s.teacherId)}
                          </span>
                          {monthName(s.month)}
                        </td>
                        <td>
                          {s.taught} of {s.lessons}
                        </td>
                        <td className="num">{formatMoney(s.gross, s.currency)}</td>
                        <td className="num font-semibold">{formatMoney(s.net, s.currency)}</td>
                        <td className="num">{formatMoney(s.fee, s.currency)}</td>
                        <td className="whitespace-nowrap">{STATUS[s.status]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </QueryStateGuard>
  );
}

function Withdrawal({
  statement: s,
  name,
  canSend,
  onChanged,
}: {
  statement: StatementDto;
  name: string;
  canSend: boolean;
  onChanged: () => void;
}) {
  const payout = s.payout!;
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"paid" | "failed" | null>(null);
  const [note, setNote] = useState("");

  const settle = async (status: "paid" | "failed") => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/payouts/${payout.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, note }),
      });
      toast.success(status === "paid" ? `${name} has been told.` : `${name} can try again.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the change.");
    } finally {
      onChanged();
      setBusy(false);
    }
  };

  const sendWithBachs = async () => {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/payouts/${payout.id}/send`, { method: "POST" });
      toast.success(`On its way to ${name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bachs could not send it.");
    } finally {
      onChanged();
      setBusy(false);
    }
  };

  return (
    <li className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="space-y-1 text-[16px]">
          <p className="text-[18px] font-semibold">
            {name}, {monthName(s.month)}
          </p>
          <p>{lessonCount(s.lessons)}, all confirmed</p>
          <p className="select-all">
            {payout.bankName}, <span className="tabular-nums">{payout.accountNumber}</span>,{" "}
            {payout.accountName}
          </p>
          <p className="text-[15px] text-[var(--ink-muted)]">Reference {payout.reference}</p>
        </div>
        <p className="text-[28px] font-extrabold leading-none tabular-nums">
          {formatMoney(payout.amount, s.currency)}
        </p>
      </div>
      {payout.note && <p className="text-[16px] font-medium">{payout.note}</p>}
      {asking === null ? (
        <div className="flex flex-wrap items-center gap-5">
          {canSend && (
            <button
              type="button"
              disabled={busy}
              className="btn-primary"
              onClick={() => void sendWithBachs()}
            >
              {busy ? "Sending…" : "Send with Bachs"}
            </button>
          )}
          <button
            type="button"
            className={canSend ? "textlink" : "btn-primary"}
            onClick={() => setAsking("paid")}
          >
            {canSend ? "I paid it another way" : "I have paid this"}
          </button>
          <button type="button" className="textlink" onClick={() => setAsking("failed")}>
            It did not go through
          </button>
        </div>
      ) : (
        <form
          className="space-y-3 max-w-xl"
          onSubmit={(e) => {
            e.preventDefault();
            void settle(asking);
          }}
        >
          {asking === "paid" ? (
            <p className="text-[16px]">
              Have you sent {formatMoney(payout.amount, s.currency)} to {payout.accountName}? This
              cannot be undone.
            </p>
          ) : (
            <label className="block space-y-1.5">
              <span className="block font-medium">What went wrong?</span>
              <input
                required
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="conservatory-input"
              />
            </label>
          )}
          <div className="flex items-center gap-5">
            <button type="submit" disabled={busy} className="btn-primary">
              {busy ? "Saving…" : asking === "paid" ? "Yes, it is paid" : `Tell ${name}`}
            </button>
            <button type="button" className="textlink" onClick={() => setAsking(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </li>
  );
}

function PercentForm({ percent, onChanged }: { percent: number; onChanged: () => void }) {
  const [value, setValue] = useState(String(percent));
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/admin/platform-percent", {
        method: "PUT",
        body: JSON.stringify({ percent: Number(value) }),
      });
      toast.success("Saved. New bookings use this share.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the share.");
    } finally {
      onChanged();
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-3">
      <h2 className="h-block">The school’s share</h2>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-3 text-[17px]">
          <span>Keep</span>
          <input
            type="number"
            required
            min={0}
            max={90}
            step={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="conservatory-input !w-24 text-right tabular-nums"
          />
          <span>% of each course</span>
        </label>
        <button type="submit" disabled={busy || value === String(percent)} className="btn-primary">
          {busy ? "Saving…" : value === String(percent) ? "Saved" : "Save"}
        </button>
      </div>
      <p className="text-[15.5px]">Courses already paid for keep the share they were sold with.</p>
    </form>
  );
}
