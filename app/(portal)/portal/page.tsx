import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  MonthSummary,
  MonthsChart,
  MonthsTable,
  groupByLease,
  type LedgerCardRow,
} from "@/components/ledger-report";
import { requireTenant } from "@/lib/auth";
import { LEDGER_SELECT, MONTHS_SHOWN, currentMonth, firstOfMonthsAgo } from "@/lib/ledger";

// The same months and the same columns the landlord sees on their dashboard,
// laid out for the one person they concern. Row level security has already
// narrowed the view to this tenant's lease (migration 0024); the filters below
// only keep the query from fetching more than the page draws.
export default async function PortalPage() {
  const { supabase, tenantId, tenantName } = await requireTenant();

  const { data, error } = await supabase
    .from("lease_monthly_ledger")
    .select(LEDGER_SELECT)
    .eq("tenant_id", tenantId)
    .gte("month", firstOfMonthsAgo())
    .order("month");

  if (error) throw new Error(`Не мога да заредя справката: ${error.message}`);

  const leases = groupByLease((data ?? []) as unknown as LedgerCardRow[]);
  // Nearly every tenant rents one place. With one lease the month's strip sits
  // beside the title; with several, each lease gets its own.
  const single = leases.length === 1;

  return (
    <div>
      <div className="flex flex-col gap-5 2xl:flex-row 2xl:items-center 2xl:gap-6">
        {/* Narrow beside the strip, so every charge in it fits on one line. */}
        <div className="shrink-0 2xl:w-48">
          <h1 className="text-3xl font-bold tracking-tight">Справка</h1>
          <p className="mt-1 text-sm text-neutral-500">
            {tenantName} · последните {MONTHS_SHOWN} месеца
          </p>
          {single && <StatementLink months={leases[0]} />}
        </div>
        {single && (
          <div className="min-w-0 2xl:flex-1">
            <MonthSummary months={leases[0]} />
          </div>
        )}
      </div>

      {leases.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center">
          <p className="text-sm text-neutral-500">
            Още няма начисления за този период. Щом наемодателят въведе наем или
            сметка, тук ще се появи справка.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-10">
          {leases.map((months) => {
            const latest = months[months.length - 1];
            const name = latest.property?.name ?? "Непознат имот";
            return (
              <div key={latest.lease_id} className="property-card space-y-6">
                {!single && (
                  <div className="space-y-3">
                    <h2 className="text-xl font-semibold tracking-tight">{name}</h2>
                    <StatementLink months={months} />
                    <MonthSummary months={months} />
                  </div>
                )}
                <MonthsTable months={months} />
                <MonthsChart months={months} title={name} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// The full statement for the month the balance belongs to: every invoice behind
// the numbers, and the version that prints.
function StatementLink({ months }: { months: LedgerCardRow[] }) {
  const current = currentMonth(months);
  const period = current.month.slice(0, 7);
  return (
    <Link
      href={`/portal/statements/${current.lease_id}/${period}`}
      className="no-print mt-2 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-neutral-900 hover:underline"
    >
      <Icon name="statement" className="h-4 w-4 shrink-0" />
      <span>
        Подробна справка за <span className="whitespace-nowrap">{period} &rarr;</span>
      </span>
    </Link>
  );
}
