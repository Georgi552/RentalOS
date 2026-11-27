import Link from "next/link";
import { requireOrganization } from "@/lib/auth";
import { monthName, shiftMonth, thisMonth, type LedgerRow } from "@/lib/ledger";
import { amountToPay } from "@/lib/statement";
import { tenantName } from "@/lib/types";
import { recordPayment } from "../actions";
import { PaymentForm, type DueInfo, type MonthChoice } from "../payment-form";

type LeaseOption = {
  id: string;
  split_rent_and_bills: boolean;
  property: { name: string } | null;
  tenant: { first_name: string; last_name: string } | null;
};

// How far back the month list reaches. The recent months sit at the top of it;
// older ones are a scroll away for a payment entered late.
const MONTHS_BACK = 24;

// Where a saved payment may send the landlord back to. A fixed list rather than
// whatever the link says, so the parameter cannot be used to redirect elsewhere.
const RETURN_PATHS = ["/rent", "/dashboard"];

export default async function RecordPaymentPage({ searchParams }: PageProps<"/rent/new">) {
  const { lease, month, kind, from } = await searchParams;
  const leaseId = typeof lease === "string" ? lease : "";
  const current = thisMonth();
  const periodMonth =
    typeof month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : current;
  const returnTo = typeof from === "string" && RETURN_PATHS.includes(from) ? from : "/rent";

  const { supabase, organizationId } = await requireOrganization();

  const { data: leaseData, error: leaseError } = await supabase
    .from("leases")
    .select("id, split_rent_and_bills, property:properties(name), tenant:tenants(first_name, last_name)")
    .eq("organization_id", organizationId)
    .in("status", ["active", "ended"])
    .order("start_date", { ascending: false });

  if (leaseError) throw new Error(`Не мога да заредя договорите: ${leaseError.message}`);

  const leases = ((leaseData ?? []) as unknown as LeaseOption[]).map((row) => ({
    value: row.id,
    label: `${row.property?.name ?? "Непознат имот"} — ${
      row.tenant ? tenantName(row.tenant) : "Непознат наемател"
    }`,
    split: row.split_rent_and_bills,
  }));

  // Next month first, then this one and back. A month asked for in the link
  // that falls outside the list - an old payment being corrected - is added.
  const newest = shiftMonth(current, 1);
  const values = Array.from({ length: MONTHS_BACK + 2 }, (_, i) => shiftMonth(newest, -i));
  if (!values.includes(periodMonth)) values.push(periodMonth);
  values.sort().reverse();
  const months: MonthChoice[] = values.map((value) => ({
    value,
    label:
      monthName(value) +
      (value === current ? " · текущ" : value === newest ? " · следващ" : ""),
  }));

  // What every lease owes in every month of the list, worked out here so that
  // changing the property or the month in the form updates the figure at once.
  // One month further back than the list, for the balance carried into it.
  const { data: ledgerData, error: ledgerError } = await supabase
    .from("lease_monthly_ledger")
    .select(
      "lease_id, month, currency, rent_due::text, bills_due::text, expenses_due::text, charges::text, bills_and_expenses_due::text, due_date, is_due, paid::text, paid_rent::text, paid_bills::text, balance::text, rent_balance::text, bills_balance::text, split_rent_and_bills",
    )
    .eq("organization_id", organizationId)
    .gte("month", `${shiftMonth(values[values.length - 1], -1)}-01`)
    .lte("month", `${values[0]}-01`)
    .order("month");

  if (ledgerError) throw new Error(`Не мога да заредя дължимото: ${ledgerError.message}`);

  const due: Record<string, DueInfo> = {};
  const previous = new Map<string, LedgerRow>();
  for (const row of (ledgerData ?? []) as unknown as LedgerRow[]) {
    const before = previous.get(row.lease_id);
    const balanceBefore = before?.balance ?? "0.00";
    const rentBalanceBefore = before?.rent_balance ?? "0.00";
    const billsBalanceBefore = before?.bills_balance ?? "0.00";

    due[`${row.lease_id}|${row.month.slice(0, 7)}`] = {
      currency: row.currency,
      split: row.split_rent_and_bills,
      rent: row.rent_due,
      bills: row.bills_due,
      expenses: row.expenses_due,
      charges: row.charges,
      billsAndExpenses: row.bills_and_expenses_due,
      balanceBefore,
      rentBalanceBefore,
      billsBalanceBefore,
      // The same figure the tenant's statement asks for: this month's charges
      // plus whatever was carried in, never below zero.
      toPay: amountToPay(row.charges, balanceBefore),
      rentToPay: amountToPay(row.rent_due, rentBalanceBefore),
      billsToPay: amountToPay(row.bills_and_expenses_due, billsBalanceBefore),
      paid: row.paid,
      paidRent: row.paid_rent,
      paidBills: row.paid_bills,
      isDue: row.is_due,
      dueDate: row.due_date,
    };
    previous.set(row.lease_id, row);
  }

  return (
    <div>
      <Link href={returnTo} className="-my-2 inline-flex min-h-9 items-center py-2 text-sm text-neutral-500 hover:text-neutral-900">
        &larr; {returnTo === "/dashboard" ? "Табло" : "Плащания"}
      </Link>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Отбележи плащане</h1>

      {leases.length === 0 ? (
        <div className="mt-6 max-w-lg rounded-lg border border-dashed border-neutral-300 px-6 py-8 text-center">
          <p className="text-sm text-neutral-500">Трябва да имаш договор, преди да отбележиш плащане.</p>
          <Link
            href="/leases/new"
            className="mt-4 inline-block rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700"
          >
            Добави договор
          </Link>
        </div>
      ) : (
        <PaymentForm
          action={recordPayment}
          leases={leases}
          months={months}
          due={due}
          defaults={{
            lease_id: leases.some((option) => option.value === leaseId) ? leaseId : "",
            period_month: periodMonth,
            kind: kind === "rent" || kind === "bills" ? kind : "",
          }}
          returnTo={returnTo}
          submitLabel="Запази плащането"
        />
      )}
    </div>
  );
}
