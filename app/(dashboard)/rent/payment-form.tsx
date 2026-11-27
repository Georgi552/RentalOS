"use client";

import { useActionState, useState } from "react";
import { Field, FormError, SelectField, SubmitRow, TextAreaField, inputClass } from "@/components/form";
import { formatMoney } from "@/lib/money";
import type { PaymentFormState } from "./actions";

export type LeaseChoice = {
  value: string;
  label: string;
  // Whether this lease settles rent and bills separately. Carried per lease
  // because the form only learns which one is meant once it is picked.
  split: boolean;
};

export type MonthChoice = { value: string; label: string };

// What one lease owes in one month, worked out on the server from the ledger.
export type DueInfo = {
  currency: string;
  split: boolean;
  rent: string;
  bills: string;
  expenses: string;
  charges: string;
  billsAndExpenses: string;
  balanceBefore: string;
  rentBalanceBefore: string;
  billsBalanceBefore: string;
  // What the tenant's statement for this month asks for.
  toPay: string;
  rentToPay: string;
  billsToPay: string;
  // What is already recorded for the month. Saving replaces it, it does not add.
  paid: string;
  paidRent: string;
  paidBills: string;
  isDue: boolean;
  dueDate: string;
};

const isZero = (value: string) => /^-?0+(\.0+)?$/.test(value);

function Line({
  label,
  amount,
  currency,
  strong,
}: {
  label: string;
  amount: string;
  currency: string;
  strong?: boolean;
}) {
  return (
    <div
      className={
        strong
          ? "flex justify-between border-t border-neutral-200 pt-1 font-medium text-neutral-900"
          : "flex justify-between"
      }
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatMoney(amount, currency)}</dd>
    </div>
  );
}

function Carried({ balance, currency }: { balance: string; currency: string }) {
  if (isZero(balance)) return null;
  return (
    <Line
      label={balance.startsWith("-") ? "Пренесен дълг" : "Пренесен кредит"}
      amount={balance.replace("-", "")}
      currency={currency}
    />
  );
}

// The figure the landlord came for, set apart, with a way to put it in the
// amount field without typing it.
function ToPay({
  label,
  amount,
  currency,
  onUse,
}: {
  label: string;
  amount: string;
  currency: string;
  onUse: (amount: string) => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-3 rounded-md bg-[var(--accent-surface)] px-3 py-2">
      <span className="min-w-0">
        <span className="block text-xs text-[var(--accent-fg)]">{label}</span>
        <span className="block text-xl font-bold tabular-nums text-[var(--accent-fg)]">
          {formatMoney(amount, currency)}
        </span>
      </span>
      {!isZero(amount) && (
        <button
          type="button"
          onClick={() => onUse(amount)}
          className="ml-auto shrink-0 rounded-md border border-[var(--accent-border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium hover:bg-neutral-50"
        >
          Попълни сумата
        </button>
      )}
    </div>
  );
}

function AlreadyPaid({ amount, currency }: { amount: string; currency: string }) {
  if (isZero(amount)) return null;
  return (
    <p className="mt-2 text-xs text-amber-700">
      За този месец вече е отбелязано {formatMoney(amount, currency)}. Новата сума го
      заменя, не се добавя към него.
    </p>
  );
}

function CombinedDue({ due, onUse }: { due: DueInfo; onUse: (amount: string) => void }) {
  return (
    <div className="rounded-lg border border-neutral-200 px-4 py-3 text-sm">
      <p className="font-medium">Дължимо за месеца</p>
      <dl className="mt-2 space-y-1 text-neutral-600">
        <Line label="Наем" amount={due.rent} currency={due.currency} />
        <Line label="Сметки" amount={due.bills} currency={due.currency} />
        {!isZero(due.expenses) && (
          <Line label="Разходи към наемателя" amount={due.expenses} currency={due.currency} />
        )}
        <Line label="Начислено за месеца" amount={due.charges} currency={due.currency} strong />
        <Carried balance={due.balanceBefore} currency={due.currency} />
      </dl>
      <ToPay label="За плащане" amount={due.toPay} currency={due.currency} onUse={onUse} />
      <AlreadyPaid amount={due.paid} currency={due.currency} />
    </div>
  );
}

// Two panels, no combined total. A single figure across both streams is exactly
// the number the split exists to stop the landlord from reaching for: money put
// towards rent must not appear to have settled a bill.
function SplitDue({
  due,
  kind,
  onUse,
}: {
  due: DueInfo;
  kind: string;
  onUse: (amount: string, kind: "rent" | "bills") => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div
        className={`rounded-lg border px-4 py-3 text-sm ${kind === "rent" ? "border-[var(--accent-border)]" : "border-neutral-200"}`}
      >
        <p className="font-medium">Наем</p>
        <dl className="mt-2 space-y-1 text-neutral-600">
          <Line label="Начислено" amount={due.rent} currency={due.currency} />
          <Carried balance={due.rentBalanceBefore} currency={due.currency} />
        </dl>
        <ToPay
          label="За плащане"
          amount={due.rentToPay}
          currency={due.currency}
          onUse={(amount) => onUse(amount, "rent")}
        />
        {kind === "rent" && <AlreadyPaid amount={due.paidRent} currency={due.currency} />}
      </div>

      <div
        className={`rounded-lg border px-4 py-3 text-sm ${kind === "bills" ? "border-[var(--accent-border)]" : "border-neutral-200"}`}
      >
        <p className="font-medium">Сметки</p>
        <dl className="mt-2 space-y-1 text-neutral-600">
          <Line label="Начислено" amount={due.billsAndExpenses} currency={due.currency} />
          <Carried balance={due.billsBalanceBefore} currency={due.currency} />
        </dl>
        <ToPay
          label="За плащане"
          amount={due.billsToPay}
          currency={due.currency}
          onUse={(amount) => onUse(amount, "bills")}
        />
        {kind === "bills" && <AlreadyPaid amount={due.paidBills} currency={due.currency} />}
      </div>
    </div>
  );
}

// The amount already recorded for this lease, month and kind: what a payment
// being corrected starts from.
function recorded(due: DueInfo | undefined, kind: string) {
  if (!due) return "";
  const amount = due.split
    ? kind === "rent"
      ? due.paidRent
      : kind === "bills"
        ? due.paidBills
        : "0.00"
    : due.paid;
  return isZero(amount) ? "" : amount;
}

export function PaymentForm({
  action,
  leases,
  months,
  due,
  defaults,
  returnTo,
  submitLabel,
}: {
  action: (state: PaymentFormState, formData: FormData) => Promise<PaymentFormState>;
  leases: LeaseChoice[];
  months: MonthChoice[];
  // Keyed "lease_id|YYYY-MM".
  due: Record<string, DueInfo>;
  defaults: { lease_id: string; period_month: string; kind: string };
  returnTo: string;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  const [leaseId, setLeaseId] = useState(state.values?.lease_id ?? defaults.lease_id);
  const [month, setMonth] = useState(state.values?.period_month ?? defaults.period_month);
  const [kind, setKind] = useState(state.values?.kind ?? defaults.kind);

  const lease = leases.find((option) => option.value === leaseId);
  const current = leaseId ? due[`${leaseId}|${month}`] : undefined;
  const needsKind = lease?.split ?? false;

  // The amount follows the choice above it until the landlord types one: it
  // starts from whatever is already recorded, so correcting a payment does not
  // mean retyping it.
  const [amount, setAmount] = useState(
    state.values?.paid_amount ?? recorded(current, defaults.kind),
  );
  const [typed, setTyped] = useState(Boolean(state.values?.paid_amount));

  function choose(next: { lease?: string; month?: string; kind?: string }) {
    const nextLease = next.lease ?? leaseId;
    const nextMonth = next.month ?? month;
    const nextKind = next.kind ?? kind;
    if (next.lease !== undefined) setLeaseId(nextLease);
    if (next.month !== undefined) setMonth(nextMonth);
    if (next.kind !== undefined) setKind(nextKind);
    if (!typed) setAmount(recorded(due[`${nextLease}|${nextMonth}`], nextKind));
  }

  function fillAmount(value: string, forKind?: "rent" | "bills") {
    if (forKind) setKind(forKind);
    setAmount(value);
    setTyped(true);
  }

  return (
    <form action={formAction} className="mt-6 max-w-xl space-y-4">
      <FormError message={state.error} />
      <input type="hidden" name="return_to" value={returnTo} />

      <SelectField
        label="Имот и договор"
        name="lease_id"
        required
        value={leaseId}
        onChange={(value) => choose({ lease: value })}
        error={state.fieldErrors?.lease_id}
        options={leases}
        placeholder="Избери договор"
      />

      <label className="block">
        <span className="text-sm font-medium">
          Месец<span className="text-red-600"> *</span>
        </span>
        <select
          name="period_month"
          required
          value={month}
          onChange={(event) => choose({ month: event.currentTarget.value })}
          className={inputClass}
          aria-invalid={state.fieldErrors?.period_month ? true : undefined}
        >
          {months.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {state.fieldErrors?.period_month && (
          <span className="mt-1 block text-xs text-red-600">{state.fieldErrors.period_month}</span>
        )}
      </label>

      {leaseId &&
        (current ? (
          current.split ? (
            <SplitDue due={current} kind={kind} onUse={fillAmount} />
          ) : (
            <CombinedDue due={current} onUse={fillAmount} />
          )
        ) : (
          <p className="rounded-lg border border-dashed border-neutral-300 px-4 py-3 text-sm text-neutral-500">
            Няма начисления по този договор за избрания месец.
          </p>
        ))}

      {needsKind && (
        <SelectField
          label="За какво е плащането"
          name="kind"
          required
          value={kind}
          onChange={(value) => choose({ kind: value })}
          error={state.fieldErrors?.kind}
          options={[
            { value: "rent", label: "Наем" },
            { value: "bills", label: "Сметки" },
          ]}
          placeholder="Избери"
          hint="По този договор наемът и сметките имат отделни баланси"
        />
      )}

      <div className="grid grid-cols-2 gap-4">
        <label className="block">
          <span className="text-sm font-medium">
            Платена сума<span className="text-red-600"> *</span>
          </span>
          <input
            name="paid_amount"
            required
            inputMode="decimal"
            value={amount}
            onChange={(event) => {
              setAmount(event.currentTarget.value);
              setTyped(true);
            }}
            placeholder="0.00"
            className={inputClass}
            aria-invalid={state.fieldErrors?.paid_amount ? true : undefined}
          />
          {state.fieldErrors?.paid_amount ? (
            <span className="mt-1 block text-xs text-red-600">{state.fieldErrors.paid_amount}</span>
          ) : (
            <span className="mt-1 block text-xs text-neutral-500">Колко е платил наемателят</span>
          )}
        </label>
        <Field
          label="Дата на плащане"
          name="payment_date"
          type="date"
          defaultValue={state.values?.payment_date ?? ""}
          error={state.fieldErrors?.payment_date}
        />
      </div>

      <TextAreaField label="Бележки" name="notes" defaultValue={state.values?.notes ?? ""} />

      <SubmitRow pending={pending} submitLabel={submitLabel} cancelHref={returnTo} />
    </form>
  );
}
