import Link from "next/link";
import { ItemsTable } from "@/components/warranties/items-table";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { todayIso } from "@/lib/warranties/dates";
import { ITEM_SELECT, type WarrantyItem } from "@/lib/warranties/types";

export const metadata = { title: "Моите покупки" };

export default async function WarrantyItemsPage() {
  const { supabase } = await requireWarrantyUser();
  const { data, error } = await supabase
    .from("warranty_items")
    .select(ITEM_SELECT)
    .order("purchase_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Не мога да заредя покупките: ${error.message}`);
  const items = (data ?? []) as unknown as WarrantyItem[];

  return (
    <div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold tracking-tight">Моите покупки</h1>
          <p className="mt-1 text-sm text-neutral-500">
            <Link href="/warranties/documents" className="underline">
              Всички документи
            </Link>
          </p>
        </div>
        <Link
          href="/warranties/items/new"
          className="inline-flex min-h-10 items-center rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-700"
        >
          + Добави покупка
        </Link>
      </div>
      <div className="mt-6">
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center text-sm text-neutral-500">
            Още няма покупки.{" "}
            <Link href="/warranties/new" className="underline">
              Качи документ
            </Link>{" "}
            или{" "}
            <Link href="/warranties/items/new" className="underline">
              въведи ръчно
            </Link>
            .
          </p>
        ) : (
          <ItemsTable items={items} today={todayIso()} />
        )}
      </div>
    </div>
  );
}
