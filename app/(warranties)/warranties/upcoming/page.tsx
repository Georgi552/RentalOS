import Link from "next/link";
import { WarrantyStatusBadge } from "@/components/warranties/status-badge";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { addDays, daysBetween, formatDate, todayIso, warrantyStatus } from "@/lib/warranties/dates";
import { cleanReminderDays, nextReminderDate } from "@/lib/warranties/reminders";
import { ITEM_SELECT, type WarrantyItem } from "@/lib/warranties/types";

export const metadata = { title: "Предстоящи гаранции" };

const HORIZON_DAYS = 180;

// Warranties ending in the next six months, nearest first, with when the next
// reminder will come. Unconfirmed end dates are listed too, marked, because
// they are the ones that will never produce a reminder until looked at.
export default async function UpcomingWarrantiesPage() {
  const { supabase } = await requireWarrantyUser();
  const today = todayIso();

  const { data, error } = await supabase
    .from("warranty_items")
    .select(ITEM_SELECT)
    .gte("warranty_end_date", today)
    .lte("warranty_end_date", addDays(today, HORIZON_DAYS))
    .order("warranty_end_date");
  if (error) throw new Error(`Не мога да заредя гаранциите: ${error.message}`);
  const items = (data ?? []) as unknown as WarrantyItem[];

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Предстоящи гаранции</h1>
      <p className="mt-1 text-sm text-neutral-500">Изтичат в следващите {HORIZON_DAYS} дни.</p>

      {items.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center text-sm text-neutral-500">
          Няма гаранции, които изтичат скоро.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
          {items.map((item) => {
            const chosen = cleanReminderDays(item.reminder_days ?? []);
            const next =
              item.warranty_confirmed && chosen.length
                ? nextReminderDate(item.warranty_end_date!, chosen, today)
                : null;
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/warranties/items/${item.id}`} className="block truncate text-sm font-medium hover:underline">
                    {item.product_name}
                  </Link>
                  <p className="text-xs text-neutral-500">
                    до {formatDate(item.warranty_end_date)} · след {daysBetween(today, item.warranty_end_date!)} дни ·{" "}
                    {next
                      ? `напомняне ${next === today ? "днес" : formatDate(next)}`
                      : chosen.length
                        ? item.warranty_confirmed
                          ? "без още напомняния"
                          : "напомнянето чака потвърждение"
                        : "без напомняне"}
                  </p>
                </div>
                <WarrantyStatusBadge status={warrantyStatus(item, today)} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
