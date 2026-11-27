import Link from "next/link";
import { balanceNote, balanceTone, dueNote, monthLabel, type LedgerRow } from "@/lib/ledger";
import { formatMoney } from "@/lib/money";
import { tenantName } from "@/lib/types";

// The months of the ledger as the landlord records payments against them: on
// /rent across every lease, and on a property's page for that property. Both
// draw a table on a wide screen and the cards below on a phone, where the
// table's balance and action columns sat off the right edge.

export type LedgerListRow = LedgerRow & {
  property?: { name: string } | null;
  tenant?: { first_name: string; last_name: string } | null;
};

export function LedgerBalance({ row }: { row: LedgerListRow }) {
  if (row.split_rent_and_bills) {
    return (
      <>
        <span className={`block text-sm font-medium whitespace-nowrap ${balanceTone(row.rent_balance)}`}>
          наем {formatMoney(row.rent_balance.replace("-", ""), row.currency)}
          <span className="ml-1 text-xs font-normal">{balanceNote(row.rent_balance)}</span>
        </span>
        <span className={`block text-xs whitespace-nowrap ${balanceTone(row.bills_balance)}`}>
          сметки {formatMoney(row.bills_balance.replace("-", ""), row.currency)}{" "}
          {balanceNote(row.bills_balance)}
        </span>
      </>
    );
  }
  return (
    <span className={`block font-medium whitespace-nowrap ${balanceTone(row.balance)}`}>
      {formatMoney(row.balance.replace("-", ""), row.currency)}
      <span className="block text-xs font-normal">{balanceNote(row.balance)}</span>
    </span>
  );
}

const actionClass =
  "inline-flex min-h-9 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium whitespace-nowrap text-neutral-900 hover:bg-neutral-50";

export function LedgerActions({ row }: { row: LedgerListRow }) {
  const href = `/rent/new?lease=${row.lease_id}&month=${monthLabel(row.month)}`;
  if (row.split_rent_and_bills) {
    // Two balances, so two entry points: one link would leave the landlord
    // guessing which stream they were about to touch.
    return (
      <span className="flex shrink-0 justify-end gap-2">
        <Link href={`${href}&kind=rent`} className={actionClass}>
          Наем
        </Link>
        <Link href={`${href}&kind=bills`} className={actionClass}>
          Сметки
        </Link>
      </span>
    );
  }
  return (
    <Link href={href} className={`${actionClass} shrink-0`}>
      {row.payment_id ? "Промени" : "Отбележи"}
    </Link>
  );
}

export function LedgerCards({
  rows,
  showProperty,
}: {
  rows: LedgerListRow[];
  // On /rent a card has to say which property it is; on a property's own page
  // it does not.
  showProperty: boolean;
}) {
  return (
    <ul className="mt-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200 md:hidden print:hidden">
      {rows.map((row) => {
        const who = row.tenant ? tenantName(row.tenant) : null;
        return (
          <li key={`${row.lease_id}-${row.month}`} className="px-4 py-3">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {showProperty ? (row.property?.name ?? "Непознат имот") : monthLabel(row.month)}
                </p>
                <p className="truncate text-xs text-neutral-500">
                  {[showProperty ? monthLabel(row.month) : null, who].filter(Boolean).join(" · ")}
                </p>
                {dueNote(row) && <p className="text-xs text-neutral-400">{dueNote(row)}</p>}
              </div>
              <div className="shrink-0 text-right">
                <LedgerBalance row={row} />
              </div>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <p className="min-w-0 flex-1 text-xs text-neutral-500">
                Начислено {formatMoney(row.charges, row.currency)}
                <br />
                Платено {formatMoney(row.paid, row.currency)}
              </p>
              <LedgerActions row={row} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
