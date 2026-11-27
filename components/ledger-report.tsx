import { Icon, type IconName } from "@/components/icons";
import { balanceTone, currentMonth, isCredit, isDebt, shortMonthName } from "@/lib/ledger";
import { addMoney, formatMoney } from "@/lib/money";
import { compareMoney } from "@/lib/types";

// One lease, read month by month: a strip with this month's charges and the
// balance, a table of the months, and a chart.
//
// The landlord's dashboard and the tenant's portal render these same pieces
// rather than each drawing its own. They carry three rules - which month the
// balance belongs to (currentMonth), that a split lease is read as two
// balances, and that a month before its due date is "предстои" rather than a
// debt - and a second copy of those rules would be a second chance for the two
// sides to disagree about what the tenant owes. Every figure comes straight off
// lease_monthly_ledger.

// Categorical slots 1 and 6 of the validated order (blue, green).
// Validated on this pair: CVD delta-E 26.5, normal-vision 29.0, both above 3:1.
export const CHARGES_COLOR = "#2a78d6";
export const PAID_COLOR = "#008300";

export type ChartMonth = {
  month: string;
  currency: string;
  rent_due: string;
  bills_electricity: string;
  bills_water: string;
  bills_heating: string;
  bills_building_fee: string;
  bills_internet: string;
  bills_other: string;
  expenses_due: string;
  charges: string;
  charges_due: string;
  paid_rent: string;
  paid_bills: string;
  bills_and_expenses_due: string;
  rent_balance: string;
  bills_balance: string;
  split_rent_and_bills: boolean;
  due_date: string;
  is_due: boolean;
  paid: string;
  balance: string;
};

export type LedgerCardRow = ChartMonth & {
  lease_id: string;
  property_id: string;
  property: { id: string; name: string } | null;
  tenant: { id: string; first_name: string; last_name: string } | null;
};

// Months arrive flat and ordered. One card per lease, cards sorted by property
// name so the dashboard does not reshuffle between reloads.
export function groupByLease(rows: LedgerCardRow[]) {
  const byLease = new Map<string, LedgerCardRow[]>();
  for (const row of rows) {
    const list = byLease.get(row.lease_id);
    if (list) list.push(row);
    else byLease.set(row.lease_id, [row]);
  }

  return [...byLease.values()].sort((a, b) =>
    (a[a.length - 1].property?.name ?? "").localeCompare(
      b[b.length - 1].property?.name ?? "",
      "bg",
    ),
  );
}

// ---------------------------------------------------------------------------

const isZero = (value: string) => compareMoney(value, "0.00") === 0;
const abs = (value: string) => value.replace("-", "");

// What the chart leaves out and the table gathers into one column.
const otherCharges = (month: ChartMonth) =>
  addMoney(month.bills_internet, month.bills_other, month.expenses_due);

type Part = { label: string; icon: IconName; value: (month: ChartMonth) => string };

const RENT_PART: Part = { label: "Наем", icon: "properties", value: (m) => m.rent_due };

const BILL_PARTS: Part[] = [
  { label: "Ток", icon: "electricity", value: (m) => m.bills_electricity },
  { label: "Вода", icon: "water", value: (m) => m.bills_water },
  { label: "Топлофикация", icon: "heating", value: (m) => m.bills_heating },
  { label: "Входна такса", icon: "building_fee", value: (m) => m.bills_building_fee },
  { label: "Интернет", icon: "internet", value: (m) => m.bills_internet },
  { label: "Друга сметка", icon: "other", value: (m) => m.bills_other },
  { label: "Разходи", icon: "expenses", value: (m) => m.expenses_due },
];

function currencySymbol(currency: string) {
  return currency === "BGN" ? "лв." : "€";
}

// ---------------------------------------------------------------------------
// This month, in one strip

function BalanceLine({ label, balance, currency }: { label?: string; balance: string; currency: string }) {
  const prefix = label ? `${label}: ` : "";
  if (isDebt(balance)) {
    return (
      <p className={`text-xs font-medium ${balanceTone(balance)}`}>
        {prefix}остава {formatMoney(abs(balance), currency)}
      </p>
    );
  }
  if (isCredit(balance)) {
    return (
      <p className={`text-xs font-medium ${balanceTone(balance)}`}>
        {prefix}надплатено {formatMoney(balance, currency)}
      </p>
    );
  }
  return <p className="text-xs text-[var(--accent-fg)] opacity-80">{prefix}платено изцяло</p>;
}

export function MonthSummary({
  months,
  action,
}: {
  months: ChartMonth[];
  // Something to do about the total, drawn under it: the landlord's
  // "Отбележи плащане". The tenant's portal passes nothing.
  action?: React.ReactNode;
}) {
  const current = currentMonth(months);
  const latest = months[months.length - 1];
  const currency = current.currency;

  // Rent always, then only the bills this month actually carries.
  const parts = [RENT_PART, ...BILL_PARTS.filter((part) => !isZero(part.value(current)))];

  return (
    <div className="overflow-hidden rounded-xl border border-[var(--accent-border)] bg-[var(--surface)] shadow-sm">
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-stretch">
        <div className="col-span-2 flex items-center gap-3 px-5 py-4 xl:gap-2.5 xl:px-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[var(--accent-surface)] text-[var(--accent-fg)]">
            <Icon name="calendar" className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-xs text-neutral-500">Текущ месец</span>
            <span className="block text-base font-semibold tabular-nums">
              {current.month.slice(0, 7)}
            </span>
          </span>
        </div>

        {parts.map((part) => (
          <div
            key={part.label}
            className="flex items-center gap-3 px-5 py-3 sm:border-l sm:border-[var(--border)] sm:py-4 xl:flex-1 xl:gap-2 xl:px-3.5"
          >
            {/* Dropped where the strip runs the full width of a narrower page, so
                every charge still fits on one line. */}
            <Icon name={part.icon} className="h-5 w-5 shrink-0 text-neutral-500 xl:max-2xl:hidden" />
            <span>
              <span className="block text-xs whitespace-nowrap text-neutral-500">{part.label}</span>
              <span className="block text-sm font-semibold tabular-nums">
                {formatMoney(part.value(current), currency)}
              </span>
            </span>
          </div>
        ))}

        <div className="col-span-2 bg-[var(--accent-surface)] px-6 py-4 sm:ml-auto sm:min-w-56 sm:grow xl:min-w-0 xl:grow-0 xl:px-5">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent-fg)]">
            <Icon name="sum" className="h-4 w-4" />
            Обща сума
          </p>
          <p className="mt-0.5 text-2xl font-bold tabular-nums text-[var(--accent-fg)]">
            {formatMoney(current.charges, currency)}
          </p>
          {current.split_rent_and_bills ? (
            // Two agreements, two balances: one number would hide a rent credit
            // sitting on top of an unpaid bill.
            <div className="mt-1 space-y-0.5">
              <BalanceLine label="Наем" balance={current.rent_balance} currency={currency} />
              <BalanceLine label="Сметки" balance={current.bills_balance} currency={currency} />
            </div>
          ) : (
            <div className="mt-1">
              <BalanceLine balance={current.balance} currency={currency} />
            </div>
          )}
          {action && <div className="no-print mt-3">{action}</div>}
        </div>
      </div>

      {!latest.is_due && !isZero(latest.charges) && (
        <p className="border-t border-neutral-200 px-5 py-2 text-xs text-neutral-500">
          Следващ месец {latest.month.slice(0, 7)}:{" "}
          <span className="font-medium text-neutral-700">
            {formatMoney(latest.charges, latest.currency)}
          </span>{" "}
          с падеж <span className="whitespace-nowrap">{latest.due_date}</span>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The months, as a table

type Column = {
  label: string;
  value: (month: ChartMonth) => string;
  // The figure the row is read by, set apart in its own tinted column.
  highlight?: boolean;
  // Left out when it is zero in every month shown: a tenant without district
  // heating does not need a column of €0.00.
  optional?: boolean;
  paid?: boolean;
  balance?: boolean;
};

const COMBINED_COLUMNS: Column[] = [
  { label: "Месечна сума", value: (m) => m.charges, highlight: true },
  { label: "Наем", value: (m) => m.rent_due },
  { label: "Ток", value: (m) => m.bills_electricity, optional: true },
  { label: "Вода", value: (m) => m.bills_water, optional: true },
  { label: "Топлофикация", value: (m) => m.bills_heating, optional: true },
  { label: "Входна такса", value: (m) => m.bills_building_fee, optional: true },
  { label: "Друго", value: otherCharges, optional: true },
  { label: "Платено", value: (m) => m.paid, paid: true },
  { label: "Баланс", value: (m) => m.balance, balance: true },
];

// A split lease is read as two tables for the same reason the chart has two
// panels: a single row invites adding the two balances together.
const RENT_COLUMNS: Column[] = [
  { label: "Наем", value: (m) => m.rent_due, highlight: true },
  { label: "Платено", value: (m) => m.paid_rent, paid: true },
  { label: "Баланс", value: (m) => m.rent_balance, balance: true },
];

const BILLS_COLUMNS: Column[] = [
  { label: "Сметки", value: (m) => m.bills_and_expenses_due, highlight: true },
  { label: "Ток", value: (m) => m.bills_electricity, optional: true },
  { label: "Вода", value: (m) => m.bills_water, optional: true },
  { label: "Топлофикация", value: (m) => m.bills_heating, optional: true },
  { label: "Входна такса", value: (m) => m.bills_building_fee, optional: true },
  { label: "Друго", value: otherCharges, optional: true },
  { label: "Платено", value: (m) => m.paid_bills, paid: true },
  { label: "Баланс", value: (m) => m.bills_balance, balance: true },
];

function Cell({ column, month }: { column: Column; month: ChartMonth }) {
  const raw = column.value(month);

  if (column.paid && !month.is_due && isZero(raw)) {
    return <span className="text-neutral-400">&mdash;</span>;
  }

  if (column.balance) {
    if (isZero(raw)) return <span className="text-neutral-500">{formatMoney("0.00", month.currency)}</span>;
    return (
      <span className={balanceTone(raw)}>
        {formatMoney(abs(raw), month.currency)}
        <span className="ml-1 text-xs">{isDebt(raw) ? "дълг" : "в повече"}</span>
      </span>
    );
  }

  return <>{formatMoney(raw, month.currency)}</>;
}

// The same months on a phone, one card each. A table of ten columns in a
// 340px card showed three of them and cut the fourth mid-figure, with nothing
// to say there was more to the right. A card lists only what is not zero, so a
// month without heating does not carry a line of €0.00.
function MonthCards({ months, columns }: { months: ChartMonth[]; columns: Column[] }) {
  const highlight = columns.find((column) => column.highlight);
  const rest = columns.filter((column) => !column.highlight);

  return (
    <div className="space-y-2 sm:hidden print:hidden">
      {[...months].reverse().map((month) => (
        <div key={month.month} className="rounded-lg border border-neutral-200 px-3 py-2.5">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold tabular-nums">{month.month.slice(0, 7)}</span>
            {!month.is_due && (
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500">
                предстои
              </span>
            )}
            {highlight && (
              <span className="ml-auto text-base font-bold tabular-nums text-[var(--accent-fg)]">
                {formatMoney(highlight.value(month), month.currency)}
              </span>
            )}
          </div>
          <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm tabular-nums">
            {rest
              .filter((column) => column.paid || column.balance || !isZero(column.value(month)))
              .map((column) => (
                <div key={column.label} className="contents">
                  <dt className="text-neutral-500">{column.label}</dt>
                  <dd className="text-right">
                    <Cell column={column} month={month} />
                  </dd>
                </div>
              ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

function MonthTable({
  months,
  columns,
  title,
}: {
  months: ChartMonth[];
  columns: Column[];
  title?: string;
}) {
  const shown = columns.filter(
    (column) => !column.optional || months.some((month) => !isZero(column.value(month))),
  );

  return (
    <div>
      {title && <h3 className="mb-2 px-1 text-sm font-semibold">{title}</h3>}
      <MonthCards months={months} columns={shown} />
      <div className="hidden overflow-x-auto sm:block print:block">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-neutral-500">
              <th className="px-3 py-3 2xl:px-4 text-left font-semibold whitespace-nowrap text-foreground">
                Месец
              </th>
              {shown.map((column) => (
                <th
                  key={column.label}
                  className={`px-3 py-3 2xl:px-4 text-right font-medium whitespace-nowrap ${
                    column.highlight
                      ? "rounded-t-lg bg-[var(--accent-surface)] font-semibold text-[var(--accent-fg)]"
                      : ""
                  }`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...months].reverse().map((month, index, rows) => (
              <tr
                key={month.month}
                className={index < rows.length - 1 ? "border-b border-neutral-200" : ""}
              >
                <td className="px-3 py-2.5 2xl:px-4 whitespace-nowrap">
                  {month.month.slice(0, 7)}
                  {!month.is_due && (
                    <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-500">
                      предстои
                    </span>
                  )}
                </td>
                {shown.map((column) => (
                  <td
                    key={column.label}
                    className={`px-3 py-2.5 2xl:px-4 text-right whitespace-nowrap ${
                      column.highlight
                        ? `bg-[var(--accent-surface)] font-semibold ${index === rows.length - 1 ? "rounded-b-lg" : ""}`
                        : ""
                    }`}
                  >
                    <Cell column={column} month={month} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function MonthsTable({ months }: { months: ChartMonth[] }) {
  return (
    <section className="rounded-xl border border-neutral-200 bg-[var(--surface)] p-2 shadow-sm sm:p-3">
      {months[0].split_rent_and_bills ? (
        <div className="space-y-6">
          <MonthTable months={months} columns={RENT_COLUMNS} title="Наем" />
          <MonthTable months={months} columns={BILLS_COLUMNS} title="Сметки" />
        </div>
      ) : (
        <MonthTable months={months} columns={COMBINED_COLUMNS} />
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// The months, as a chart
//
// HTML rather than SVG so that it fills the width it is given while its text
// stays at the size of the text around it; an SVG stretched to the page would
// scale its labels along with it. Number() appears only to turn an amount into
// a bar height.

type Series = { key: keyof ChartMonth; label: string; color: string };

// A scale of four or five round steps that starts at zero. A bar that does not
// start at zero makes a 5% difference look like a doubling.
function scale(peak: number) {
  if (peak <= 0) return { max: 100, ticks: [0, 50, 100] };
  const rough = peak / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * magnitude).find((n) => n >= rough)!;
  const max = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let tick = 0; tick <= max + step / 2; tick += step) ticks.push(tick);
  return { max, ticks };
}

function tickLabel(value: number) {
  return value.toLocaleString("en-US").replace(/,/g, " ");
}

function BarPanel({
  months,
  series,
  labelKey,
  height,
}: {
  months: ChartMonth[];
  series: Series[];
  // The series whose amount is written above each month.
  labelKey: keyof ChartMonth;
  height: string;
}) {
  const peak = Math.max(...months.flatMap((m) => series.map((s) => Number(m[s.key]))), 0);
  const { max, ticks } = scale(peak);
  const pct = (value: string) => (Number(value) / max) * 100;

  return (
    // Room above the plot for the amount over the tallest bar.
    <div className="pt-10">
      <div className={`relative ml-12 ${height}`}>
        {ticks.map((tick) => (
          <div
            key={tick}
            className={`absolute inset-x-0 border-t ${tick === 0 ? "border-[var(--chart-grid-strong)]" : "border-[var(--chart-grid)]"}`}
            style={{ bottom: `${(tick / max) * 100}%` }}
          >
            <span className="absolute -left-12 w-10 -translate-y-1/2 text-right text-[11px] text-[var(--chart-label-muted)] tabular-nums">
              {tickLabel(tick)}
            </span>
          </div>
        ))}

        <div className="relative flex h-full items-end">
          {months.map((month) => {
            const labelled = month[labelKey] as string;
            const title = [
              month.month.slice(0, 7),
              ...series.map((s) => `${s.label}: ${formatMoney(month[s.key] as string, month.currency)}`),
              month.is_due ? null : `Още не е дължимо · падеж ${month.due_date}`,
            ]
              .filter(Boolean)
              .join("\n");

            return (
              <div
                key={month.month}
                title={title}
                className="relative flex h-full flex-1 items-end justify-center gap-1"
              >
                {series.map((s) => (
                  <div
                    key={s.key}
                    className="relative w-[36%] max-w-16"
                    style={{ height: `${pct(month[s.key] as string)}%` }}
                  >
                    <div
                      className="h-full w-full rounded-t-md"
                      style={{
                        background: s.color,
                        // Not yet due is drawn faint: the amount is real but is
                        // not owed today. What was paid is never faint.
                        opacity: month.is_due || String(s.key).startsWith("paid") ? 1 : 0.4,
                      }}
                    />
                    {/* Over the bar it names, not over whichever bar is taller:
                        a large payment must not lift the charge's label. */}
                    {s.key === labelKey && !isZero(labelled) && (
                      <span className="absolute bottom-full left-1/2 z-10 mb-2.5 hidden -translate-x-1/2 rounded-md border border-neutral-200 bg-[var(--surface)] px-2 py-1 text-xs font-semibold whitespace-nowrap shadow-sm tabular-nums md:block">
                        {formatMoney(labelled, month.currency)}
                        <span
                          aria-hidden
                          className="absolute top-full left-1/2 -mt-1 h-2 w-2 -translate-x-1/2 rotate-45 border-r border-b border-neutral-200 bg-[var(--surface)]"
                        />
                      </span>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function MonthAxis({ months }: { months: ChartMonth[] }) {
  return (
    <div className="ml-12 flex pt-2">
      {months.map((month) => (
        <span
          key={month.month}
          className="flex-1 text-center text-[11px] whitespace-nowrap text-[var(--chart-label)] tabular-nums sm:text-xs"
        >
          {/* Six "2026-06" labels do not fit side by side on a phone; "юни"
              does. */}
          <span className="sm:hidden">{shortMonthName(month.month)}</span>
          <span className="hidden sm:inline">{month.month.slice(0, 7)}</span>
        </span>
      ))}
    </div>
  );
}

function Legend({ series }: { series: { label: string; color: string }[] }) {
  return (
    <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
      {series.map((entry) => (
        <span key={entry.label} className="flex items-center gap-2 text-sm text-neutral-600">
          <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: entry.color }} />
          {entry.label}
        </span>
      ))}
    </div>
  );
}

export function MonthsChart({ months, title }: { months: ChartMonth[]; title: string }) {
  const symbol = currencySymbol(months[0].currency);
  const split = months[0].split_rent_and_bills;

  return (
    <section className="rounded-xl border border-neutral-200 bg-[var(--surface)] px-4 py-5 shadow-sm sm:px-6">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>

      <figure
        className="m-0 mt-3"
        role="img"
        aria-label={split ? "Наем и сметки по месеци" : "Задължение и платено по месеци"}
      >
        {split ? (
          <div className="space-y-4">
            {(
              [
                ["Наем", "rent_due", "paid_rent"],
                ["Сметки", "bills_and_expenses_due", "paid_bills"],
              ] as const
            ).map(([label, due, paid]) => (
              <div key={label}>
                <p className="text-xs text-[var(--chart-label-muted)]">
                  {label}, {symbol}
                </p>
                <BarPanel
                  months={months}
                  labelKey={due}
                  height="h-40"
                  series={[
                    { key: due, label: `${label} дължимо`, color: CHARGES_COLOR },
                    { key: paid, label: `${label} платено`, color: PAID_COLOR },
                  ]}
                />
              </div>
            ))}
            <MonthAxis months={months} />
          </div>
        ) : (
          <>
            <p className="text-xs text-[var(--chart-label-muted)]">Сума, {symbol}</p>
            <BarPanel
              months={months}
              labelKey="charges"
              height="h-56"
              series={[
                { key: "charges", label: "Задължение", color: CHARGES_COLOR },
                { key: "paid", label: "Платено", color: PAID_COLOR },
              ]}
            />
            <MonthAxis months={months} />
          </>
        )}

        <Legend
          series={[
            { label: split ? "Дължимо" : "Задължение (наем + сметки)", color: CHARGES_COLOR },
            { label: "Платено", color: PAID_COLOR },
          ]}
        />
      </figure>
    </section>
  );
}
