import Link from "next/link";
import { Icon } from "@/components/icons";
import {
  MonthSummary,
  MonthsChart,
  MonthsTable,
  groupByLease,
  type LedgerCardRow,
} from "@/components/ledger-report";
import { PrintButton } from "@/components/print-button";
import { requireOrganization } from "@/lib/auth";
import { LEDGER_SELECT, MONTHS_SHOWN, currentMonth, firstOfMonthsAgo } from "@/lib/ledger";
import { tenantName } from "@/lib/types";

// One section per lease, in the same layout the tenant sees in the portal, with
// the landlord's way out of it: to the property, the tenant, the statement and
// the CSV export.
export default async function DashboardPage() {
  const { supabase, organizationId } = await requireOrganization();

  const { data, error } = await supabase
    .from("lease_monthly_ledger")
    .select(LEDGER_SELECT)
    .eq("organization_id", organizationId)
    .gte("month", firstOfMonthsAgo())
    .order("month");

  if (error) throw new Error(`Не мога да заредя таблото: ${error.message}`);

  const leases = groupByLease((data ?? []) as unknown as LedgerCardRow[]);

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Табло</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Последните {MONTHS_SHOWN} месеца по имот.
      </p>

      {leases.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center">
          <p className="text-sm text-neutral-500">
            Още няма данни. Създай{" "}
            <Link href="/properties/new" className="underline">
              имот
            </Link>{" "}
            и активен{" "}
            <Link href="/leases/new" className="underline">
              договор
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="mt-8 space-y-12">
          {leases.map((months) => (
            <LeaseSection key={months[months.length - 1].lease_id} months={months} />
          ))}
        </div>
      )}
    </div>
  );
}

function LeaseSection({ months }: { months: LedgerCardRow[] }) {
  const latest = months[months.length - 1];
  const period = currentMonth(months).month.slice(0, 7);
  const linkClass =
    "inline-flex items-center gap-1.5 text-sm font-medium text-neutral-900 hover:underline";

  return (
    <section className="property-card space-y-6 border-t border-neutral-200 pt-8 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-5 2xl:flex-row 2xl:items-center 2xl:gap-6">
        {/* Narrow beside the strip, so every charge in it fits on one line. */}
        <div className="shrink-0 2xl:w-48">
          <h2 className="text-xl font-bold tracking-tight">
            {latest.property ? (
              <Link href={`/properties/${latest.property.id}`} className="hover:underline">
                {latest.property.name}
              </Link>
            ) : (
              "Непознат имот"
            )}
          </h2>
          <p className="mt-0.5 text-sm text-neutral-500">
            {latest.tenant ? (
              <Link href={`/tenants/${latest.tenant.id}`} className="hover:underline">
                {tenantName(latest.tenant)}
              </Link>
            ) : (
              "Непознат наемател"
            )}
          </p>

          <div className="no-print mt-3 flex flex-wrap gap-x-4 gap-y-1.5 2xl:flex-col 2xl:items-start">
            <Link href={`/statements/${latest.lease_id}/${period}`} className={linkClass}>
              <Icon name="statement" className="h-4 w-4 shrink-0" />
              <span>
                Справка за <span className="whitespace-nowrap">{period} &rarr;</span>
              </span>
            </Link>
            <a href={`/properties/${latest.property_id}/export?table=breakdown`} className={linkClass}>
              <Icon name="download" className="h-4 w-4 shrink-0" />
              CSV
            </a>
            <PrintButton label="PDF / печат" />
          </div>
        </div>

        <div className="min-w-0 2xl:flex-1">
          <MonthSummary
            months={months}
            action={
              <Link
                href={`/rent/new?lease=${latest.lease_id}&month=${period}&from=/dashboard`}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--button-primary)] px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--button-primary-fg)] hover:bg-[var(--button-primary-hover)]"
              >
                <Icon name="rent" className="h-4 w-4" />
                Отбележи плащане
              </Link>
            }
          />
        </div>
      </div>

      <MonthsTable months={months} />
      <MonthsChart months={months} title="По месеци" />
    </section>
  );
}
