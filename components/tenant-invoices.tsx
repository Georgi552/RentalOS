import { Icon, type IconName } from "@/components/icons";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatBytes } from "@/lib/documents";
import { BILL_TYPE_LABELS, label } from "@/lib/labels";
import { addMoney, formatMoney } from "@/lib/money";

type ChargeRow = {
  bill_id: string;
  bill_type: string;
  provider: string | null;
  period_start: string | null;
  period_end: string | null;
  issue_date: string | null;
  amount: string;
  currency: string;
  month: string;
};

type DocumentRow = {
  id: string;
  filename: string;
  file_size: number | null;
  created_at: string;
  property: { name: string } | null;
  // A document carries at most one bill in practice, but the foreign key is
  // one-to-many, so PostgREST hands back an array.
  bills: { id: string; bill_type: string; provider: string | null }[];
};

type Line = {
  key: string;
  title: string;
  icon: IconName;
  provider: string | null;
  property: string | null;
  period: string | null;
  amount: string | null;
  currency: string | null;
  document: { id: string; size: number | null } | null;
};

type Month = { month: string; lines: Line[]; totals: Map<string, string> };

const MONTH_NAMES = [
  "Януари", "Февруари", "Март", "Април", "Май", "Юни",
  "Юли", "Август", "Септември", "Октомври", "Ноември", "Декември",
];

function monthTitle(month: string) {
  const [year, index] = month.split("-");
  return `${MONTH_NAMES[Number(index) - 1]} ${year}`;
}

const BILL_ICONS: Record<string, IconName> = {
  electricity: "electricity",
  water: "water",
  heating: "heating",
  building_fee: "building_fee",
  internet: "internet",
  other: "other",
};

// Every invoice for the properties this tenant rents, gathered under the month
// it is charged in. That month comes from lease_bill_charges, the one place that
// decides it, so a month's total here is the bills part of the same month on
// the report - not a second opinion on it.
//
// Which rows are visible is decided by the policies, not here:
// documents_select_tenant scopes by property, and the storage policy scopes the
// file itself, so a document for another property cannot be downloaded either,
// whatever id is typed into the URL.
export async function loadInvoiceMonths(supabase: SupabaseClient, tenantId: string) {
  // The policies already narrow every row below to this tenant. These two
  // filters say the same thing in the query, as the report does.
  const { data: leaseData, error: leaseError } = await supabase
    .from("leases")
    .select("id, property_id")
    .eq("tenant_id", tenantId);
  if (leaseError) throw new Error(`Не мога да заредя договорите: ${leaseError.message}`);

  const leaseIds = (leaseData ?? []).map((lease) => lease.id as string);
  const propertyIds = [...new Set((leaseData ?? []).map((lease) => lease.property_id as string))];

  const [charges, documents] = await Promise.all([
    supabase
      .from("lease_bill_charges")
      .select(
        "bill_id, bill_type, provider, period_start, period_end, issue_date, amount::text, currency, month",
      )
      .in("lease_id", leaseIds)
      .order("month", { ascending: false })
      .order("period_end", { ascending: true, nullsFirst: false }),
    supabase
      .from("documents")
      .select(
        "id, filename, file_size, created_at, property:properties(name), bills(id, bill_type, provider)",
      )
      .in("property_id", propertyIds)
      .order("created_at", { ascending: false }),
  ]);

  if (charges.error) throw new Error(`Не мога да заредя сметките: ${charges.error.message}`);
  if (documents.error) throw new Error(`Не мога да заредя фактурите: ${documents.error.message}`);

  const docs = (documents.data ?? []) as unknown as DocumentRow[];
  const docByBill = new Map<string, DocumentRow>();
  for (const doc of docs) for (const bill of doc.bills) docByBill.set(bill.id, doc);

  const properties = new Set(docs.map((doc) => doc.property?.name).filter(Boolean));
  const showProperty = properties.size > 1;

  const months = new Map<string, Month>();
  const monthFor = (month: string) => {
    let entry = months.get(month);
    if (!entry) {
      entry = { month, lines: [], totals: new Map() };
      months.set(month, entry);
    }
    return entry;
  };

  // A bill on two of this tenant's leases (a renewal on the same property)
  // appears in the view once per lease; it is one invoice.
  const seen = new Set<string>();
  for (const charge of (charges.data ?? []) as unknown as ChargeRow[]) {
    if (seen.has(charge.bill_id)) continue;
    seen.add(charge.bill_id);

    const doc = docByBill.get(charge.bill_id) ?? null;
    const entry = monthFor(charge.month.slice(0, 7));
    entry.lines.push({
      key: charge.bill_id,
      title: label(BILL_TYPE_LABELS, charge.bill_type),
      icon: BILL_ICONS[charge.bill_type] ?? "file",
      provider: charge.provider,
      property: doc?.property?.name ?? null,
      period:
        charge.period_start && charge.period_end
          ? `${charge.period_start} – ${charge.period_end}`
          : charge.issue_date,
      amount: charge.amount,
      currency: charge.currency,
      document: doc ? { id: doc.id, size: doc.file_size } : null,
    });
    entry.totals.set(
      charge.currency,
      addMoney(entry.totals.get(charge.currency) ?? "0.00", charge.amount),
    );
  }

  // A document with no bill charged to this tenant - a supplement, a letter, an
  // invoice the landlord keeps - is still theirs to read. It goes under the
  // month it was filed, with no amount, so it adds nothing to a total.
  for (const doc of docs) {
    if (doc.bills.some((bill) => seen.has(bill.id))) continue;
    const bill = doc.bills[0];
    monthFor(doc.created_at.slice(0, 7)).lines.push({
      key: doc.id,
      title: doc.filename,
      icon: "file",
      provider: bill?.provider ?? null,
      property: doc.property?.name ?? null,
      period: doc.created_at.slice(0, 10),
      amount: null,
      currency: null,
      document: { id: doc.id, size: doc.file_size },
    });
  }

  const ordered = [...months.values()].sort((a, b) => b.month.localeCompare(a.month));
  return { months: ordered, showProperty };
}

export function InvoiceMonths({
  months: ordered,
  showProperty,
}: Awaited<ReturnType<typeof loadInvoiceMonths>>) {
  return (
    <>
      {ordered.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center">
          <p className="text-sm text-neutral-500">Още няма фактури за имота.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {ordered.map((month, index) => (
            <details
              key={month.month}
              open={index === 0}
              className="group overflow-hidden rounded-xl border border-neutral-200 bg-[var(--surface)] shadow-sm open:border-[var(--accent-border)]"
            >
              <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 hover:bg-neutral-50 group-open:bg-[var(--accent-surface)] [&::-webkit-details-marker]:hidden">
                <Icon name="calendar" className="h-5 w-5 shrink-0 text-neutral-500" />
                <span className="min-w-0">
                  <span className="block text-base font-semibold">{monthTitle(month.month)}</span>
                  <span className="block text-xs text-neutral-500">
                    {month.lines.length}{" "}
                    {month.lines.length === 1 ? "документ" : "документа"}
                  </span>
                </span>
                <span className="ml-auto text-right text-lg font-bold tabular-nums">
                  {month.totals.size === 0
                    ? "—"
                    : [...month.totals].map(([currency, total]) => (
                        <span key={currency} className="block">
                          {formatMoney(total, currency)}
                        </span>
                      ))}
                </span>
                <Icon
                  name="chevron"
                  className="h-5 w-5 shrink-0 text-neutral-500 transition-transform group-open:rotate-180"
                />
              </summary>

              <div className="px-3 pb-3 sm:px-4">
                <div className="mt-3 hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_7rem_5rem_2.5rem] items-center gap-4 rounded-lg bg-neutral-50 px-3 py-2 text-xs font-medium text-neutral-500 md:grid">
                  <span>Документ</span>
                  <span>Период</span>
                  <span className="text-right">Сума</span>
                  <span className="text-right">Размер</span>
                  <span />
                </div>
                <ul className="divide-y divide-neutral-200">
                  {month.lines.map((line) => (
                    <InvoiceLine key={line.key} line={line} showProperty={showProperty} />
                  ))}
                </ul>
              </div>
            </details>
          ))}
        </div>
      )}
    </>
  );
}

function InvoiceLine({ line, showProperty }: { line: Line; showProperty: boolean }) {
  const subtitle = [
    line.provider,
    showProperty ? line.property : null,
    line.document ? null : "без документ",
  ]
    .filter(Boolean)
    .join(" · ");

  const content = (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <Icon
          name={line.icon}
          className={`h-5 w-5 shrink-0 ${line.icon === "water" ? "text-sky-500" : "text-neutral-600"}`}
        />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{line.title}</span>
          {subtitle && <span className="block truncate text-xs text-neutral-500">{subtitle}</span>}
          {/* On a phone the period moves under the name instead of a column. */}
          {line.period && (
            <span className="block text-xs text-neutral-500 tabular-nums md:hidden">{line.period}</span>
          )}
        </span>
      </span>
      <span className="hidden text-sm tabular-nums md:block">{line.period ?? "—"}</span>
      <span className="text-right text-sm font-semibold whitespace-nowrap tabular-nums">
        {line.amount && line.currency ? formatMoney(line.amount, line.currency) : "—"}
      </span>
      <span className="hidden text-right text-xs text-neutral-500 tabular-nums md:block">
        {line.document ? formatBytes(line.document.size) : "—"}
      </span>
      <span className="hidden justify-end text-neutral-600 md:flex">
        {line.document && <Icon name="download" className="h-5 w-5" />}
      </span>
    </>
  );

  const grid =
    "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-3 py-3 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_7rem_5rem_2.5rem]";

  return (
    <li>
      {line.document ? (
        <a
          href={`/documents/${line.document.id}/download`}
          target="_blank"
          rel="noreferrer"
          title="Изтегли"
          className={`${grid} rounded-md hover:bg-neutral-50`}
        >
          {content}
        </a>
      ) : (
        <div className={grid}>{content}</div>
      )}
    </li>
  );
}
