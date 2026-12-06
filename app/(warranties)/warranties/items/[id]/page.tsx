import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { WarrantyStatusBadge } from "@/components/warranties/status-badge";
import { Notice } from "@/components/warranties/notice";
import { formatMoney } from "@/lib/money";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { daysBetween, formatDate, todayIso, warrantyStatus } from "@/lib/warranties/dates";
import {
  ITEM_SELECT,
  WARRANTY_KIND_LABELS,
  WARRANTY_SOURCE_LABELS,
  type WarrantyItem,
} from "@/lib/warranties/types";
import { deleteWarrantyItem } from "../../actions";

export const metadata = { title: "Покупка" };

export default async function WarrantyItemPage({
  params,
  searchParams,
}: PageProps<"/warranties/items/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase } = await requireWarrantyUser();

  const { data } = await supabase.from("warranty_items").select(ITEM_SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();
  const item = data as unknown as WarrantyItem;
  const today = todayIso();
  const status = warrantyStatus(item, today);
  const left = item.warranty_end_date ? daysBetween(today, item.warranty_end_date) : null;

  return (
    <div className="max-w-2xl">
      <p className="text-sm">
        <Link href="/warranties/items" className="text-neutral-500 hover:text-neutral-900">
          ← Моите покупки
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 text-3xl font-bold tracking-tight">{item.product_name}</h1>
        <WarrantyStatusBadge status={status} />
      </div>

      <Notice text={query.saved ? "Записано." : undefined} />
      <Notice tone="error" text={typeof query.error === "string" ? query.error : undefined} />

      {status === "unconfirmed" && (
        <p className="mt-4 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
          Крайната дата е предположение и не е потвърдена. Няма да получиш напомняне,
          докато не я провериш в{" "}
          <Link href={`/warranties/items/${id}/edit`} className="underline">
            редакцията
          </Link>
          .
        </p>
      )}

      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <dt className="text-neutral-500">Магазин</dt>
        <dd>{item.merchant ?? "—"}</dd>
        <dt className="text-neutral-500">Категория</dt>
        <dd>{item.category ?? "—"}</dd>
        <dt className="text-neutral-500">Дата на покупка</dt>
        <dd>{formatDate(item.purchase_date)}</dd>
        <dt className="text-neutral-500">Цена</dt>
        <dd>
          {formatMoney(item.price, item.currency)}
          {item.quantity > 1 && ` · ${item.quantity} бр.`}
        </dd>
        <dt className="text-neutral-500">Гаранционен срок</dt>
        <dd>{item.warranty_duration_months !== null ? `${item.warranty_duration_months} месеца` : "—"}</dd>
        <dt className="text-neutral-500">Крайна дата</dt>
        <dd>
          {formatDate(item.warranty_end_date)}
          {item.warranty_source && (
            <span className="text-neutral-500"> ({WARRANTY_SOURCE_LABELS[item.warranty_source]})</span>
          )}
          {left !== null && left >= 0 && <span className="block text-xs text-neutral-500">след {left} дни</span>}
        </dd>
        <dt className="text-neutral-500">Вид гаранция</dt>
        <dd>{WARRANTY_KIND_LABELS[item.warranty_kind]}</dd>
        <dt className="text-neutral-500">Следващо напомняне</dt>
        <dd className="text-neutral-500">
          {item.reminder_enabled ? "Напомнянията идват в следваща версия." : "Изключени"}
        </dd>
        <dt className="text-neutral-500">Документ</dt>
        <dd>
          {item.document_id ? (
            <Link href={`/warranties/documents/${item.document_id}`} className="underline">
              Виж документа
            </Link>
          ) : (
            "—"
          )}
        </dd>
        {item.notes && (
          <>
            <dt className="text-neutral-500">Бележки</dt>
            <dd className="whitespace-pre-line">{item.notes}</dd>
          </>
        )}
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Link href={`/warranties/items/${id}/edit`} className="text-sm font-medium underline">
          Редактирай
        </Link>
        <ConfirmDeleteButton
          action={deleteWarrantyItem.bind(null, id)}
          confirmMessage={`Да изтрия ли „${item.product_name}“?`}
        />
      </div>
    </div>
  );
}
