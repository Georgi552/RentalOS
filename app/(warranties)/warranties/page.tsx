import Link from "next/link";
import { Icon } from "@/components/icons";
import { ItemsTable } from "@/components/warranties/items-table";
import { WarrantyStatusBadge } from "@/components/warranties/status-badge";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import {
  EXPIRING_SOON_DAYS,
  daysBetween,
  formatDate,
  todayIso,
  warrantyStatus,
} from "@/lib/warranties/dates";
import {
  DOCUMENT_SELECT,
  ITEM_SELECT,
  type WarrantyDocument,
  type WarrantyItem,
} from "@/lib/warranties/types";

export const metadata = { title: "Покупки и гаранции" };

// Row level security narrows both reads to the signed-in person's own rows.
export default async function WarrantiesDashboard() {
  const { supabase } = await requireWarrantyUser();

  const [itemsResult, documentsResult] = await Promise.all([
    supabase.from("warranty_items").select(ITEM_SELECT).order("created_at", { ascending: false }),
    supabase
      .from("warranty_documents")
      .select(DOCUMENT_SELECT)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  if (itemsResult.error) throw new Error(`Не мога да заредя покупките: ${itemsResult.error.message}`);
  if (documentsResult.error) {
    throw new Error(`Не мога да заредя документите: ${documentsResult.error.message}`);
  }

  const today = todayIso();
  const items = (itemsResult.data ?? []) as unknown as WarrantyItem[];
  const documents = (documentsResult.data ?? []) as unknown as WarrantyDocument[];

  const withStatus = items.map((item) => ({ item, status: warrantyStatus(item, today) }));
  const active = withStatus.filter((r) => r.status === "active" || r.status === "expiring");
  const expiring = withStatus
    .filter((r) => r.status === "expiring")
    .sort((a, b) => (a.item.warranty_end_date! < b.item.warranty_end_date! ? -1 : 1));
  const unconfirmed = withStatus.filter((r) => r.status === "unconfirmed");

  return (
    <div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-3xl font-bold tracking-tight">Покупки и гаранции</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Всичко купено, с гаранцията и кога изтича.
          </p>
        </div>
        <Link
          href="/warranties/new"
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white shadow-sm hover:bg-neutral-700"
        >
          <span aria-hidden="true">+</span> Добави покупка
        </Link>
      </div>


      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Покупки" value={items.length} />
        <Stat label="Активни гаранции" value={active.length} />
        <Stat label={`Изтичат до ${EXPIRING_SOON_DAYS} дни`} value={expiring.length} tone="amber" />
        <Stat label="Чакат потвърждение" value={unconfirmed.length} tone="sky" />
      </dl>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold">Изтичат скоро</h2>
          {expiring.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-500">
              Няма гаранции, които изтичат в следващите {EXPIRING_SOON_DAYS} дни.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
              {expiring.map(({ item, status }) => (
                <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/warranties/items/${item.id}`} className="block truncate text-sm font-medium hover:underline">
                      {item.product_name}
                    </Link>
                    <p className="text-xs text-neutral-500">
                      {item.merchant ?? "—"} · до {formatDate(item.warranty_end_date)} (след{" "}
                      {daysBetween(today, item.warranty_end_date!)} дни)
                    </p>
                  </div>
                  <WarrantyStatusBadge status={status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold">
            Последно добавени документи{" "}
            <Link href="/warranties/documents" className="text-sm font-normal text-neutral-500 underline">
              всички
            </Link>
          </h2>
          {documents.length === 0 ? (
            <p className="mt-3 text-sm text-neutral-500">Още няма качени документи.</p>
          ) : (
            <ul className="mt-3 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
              {documents.map((doc) => (
                <li key={doc.id}>
                  <Link
                    href={`/warranties/documents/${doc.id}`}
                    className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-neutral-50"
                  >
                    <Icon name="file" className="h-5 w-5 shrink-0 text-neutral-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {doc.merchant ?? doc.file_name}
                      </span>
                      <span className="block text-xs text-neutral-500">
                        {formatDate(doc.purchase_date)} · качен {formatDate(doc.created_at.slice(0, 10))}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Всички покупки</h2>
        <div className="mt-3">
          {items.length === 0 ? (
            <p className="rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center text-sm text-neutral-500">
              Още няма покупки.{" "}
              <Link href="/warranties/new" className="underline">
                Качи първия документ
              </Link>
              .
            </p>
          ) : (
            <ItemsTable items={items} today={today} />
          )}
        </div>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "neutral",
}: {
  label: string;
  value: number;
  tone?: "neutral" | "amber" | "sky";
}) {
  const valueTone =
    tone === "amber" ? "text-amber-700" : tone === "sky" ? "text-sky-700" : "text-neutral-900";
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <dt className="text-xs font-medium text-neutral-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-bold ${valueTone}`}>{value}</dd>
    </div>
  );
}
