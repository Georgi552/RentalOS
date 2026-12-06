import Link from "next/link";
import { WarrantyStatusBadge } from "@/components/warranties/status-badge";
import { formatMoney } from "@/lib/money";
import { formatDate, warrantyStatus } from "@/lib/warranties/dates";
import type { WarrantyItem } from "@/lib/warranties/types";

export function ItemsTable({ items, today }: { items: WarrantyItem[]; today: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-neutral-200 text-xs text-neutral-500">
          <tr>
            <th className="px-4 py-2 font-medium">Продукт</th>
            <th className="px-4 py-2 font-medium">Магазин</th>
            <th className="px-4 py-2 font-medium">Купен</th>
            <th className="px-4 py-2 text-right font-medium">Цена</th>
            <th className="px-4 py-2 font-medium">Гаранция до</th>
            <th className="px-4 py-2 font-medium">Статус</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {items.map((item) => (
            <tr key={item.id}>
              <td className="px-4 py-2 font-medium">
                <Link href={`/warranties/items/${item.id}`} className="hover:underline">
                  {item.product_name}
                </Link>
              </td>
              <td className="px-4 py-2 text-neutral-600">{item.merchant ?? "—"}</td>
              <td className="px-4 py-2 whitespace-nowrap">{formatDate(item.purchase_date)}</td>
              <td className="px-4 py-2 text-right whitespace-nowrap">
                {formatMoney(item.price, item.currency)}
              </td>
              <td className="px-4 py-2 whitespace-nowrap">
                {formatDate(item.warranty_end_date)}
                {item.warranty_source === "assumed" && (
                  <span className="ml-1 text-xs text-sky-700">(предположение)</span>
                )}
              </td>
              <td className="px-4 py-2">
                <WarrantyStatusBadge status={warrantyStatus(item, today)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
