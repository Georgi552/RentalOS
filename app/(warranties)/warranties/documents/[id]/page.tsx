import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmDeleteButton } from "@/components/confirm-delete-button";
import { ItemsTable } from "@/components/warranties/items-table";
import { OcrPanel } from "@/components/warranties/ocr-panel";
import { ReviewForm } from "@/components/warranties/review-form";
import { Notice } from "@/components/warranties/notice";
import { formatMoney } from "@/lib/money";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { formatDate, todayIso } from "@/lib/warranties/dates";
import { formatBytes } from "@/lib/warranties/documents";
import { parseReceipt } from "@/lib/warranties/parse-receipt";
import { loadWarrantySettings } from "@/lib/warranties/settings";
import {
  DOCUMENT_SELECT,
  DOCUMENT_TYPE_LABELS,
  EXTRACTION_STATUS_LABELS,
  ITEM_SELECT,
  type WarrantyDocument,
  type WarrantyItem,
} from "@/lib/warranties/types";
import { deleteWarrantyDocument } from "../../actions";

export const metadata = { title: "Документ" };

export default async function WarrantyDocumentPage({
  params,
  searchParams,
}: PageProps<"/warranties/documents/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const { supabase, user } = await requireWarrantyUser();

  const [{ data: doc }, { data: itemRows }] = await Promise.all([
    supabase.from("warranty_documents").select(DOCUMENT_SELECT).eq("id", id).maybeSingle(),
    supabase.from("warranty_items").select(ITEM_SELECT).eq("document_id", id).order("created_at"),
  ]);
  if (!doc) notFound();
  const settings = await loadWarrantySettings(supabase, user.id);
  const document = doc as unknown as WarrantyDocument;
  const items = (itemRows ?? []) as unknown as WarrantyItem[];
  const fileHref = `/warranties/documents/${id}/file`;
  // Until a person confirms it, the document shows the review form, filled in
  // from what the parser makes of the text. Parsing is cheap and deterministic,
  // so it is redone on every view rather than stored.
  const confirmed = document.extraction_status === "confirmed";
  const parsed = !confirmed && document.extracted_text ? parseReceipt(document.extracted_text) : null;
  const confirmedCount = typeof query.confirmed === "string" ? Number(query.confirmed) : null;

  return (
    <div>
      <p className="text-sm">
        <Link href="/warranties/documents" className="text-neutral-500 hover:text-neutral-900">
          ← Документи
        </Link>
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">
        {document.merchant ?? DOCUMENT_TYPE_LABELS[document.document_type]}
      </h1>
      <p className="mt-1 text-sm text-neutral-500">
        {document.file_name} · {formatBytes(document.file_size)} ·{" "}
        {EXTRACTION_STATUS_LABELS[document.extraction_status]}
      </p>

      <Notice
        text={
          confirmedCount !== null
            ? `Потвърдено.${confirmedCount > 0 ? ` Записани продукти: ${confirmedCount}.` : ""}`
            : query.uploaded
              ? "Документът е качен. Изчакай разчитането, провери данните и потвърди."
              : query.saved
                ? "Записано."
                : undefined
        }
      />
      <Notice tone="error" text={typeof query.error === "string" ? query.error : undefined} />

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section>
          {document.mime_type.startsWith("image/") ? (
            <a href={fileHref} target="_blank" rel="noopener">
              {/* A signed URL behind a redirect: next/image cannot optimise it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileHref}
                alt={`Документ ${document.file_name}`}
                className="max-h-[520px] w-auto max-w-full rounded-lg border border-neutral-200"
              />
            </a>
          ) : (
            <a
              href={fileHref}
              target="_blank"
              rel="noopener"
              className="inline-flex min-h-10 items-center rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium hover:bg-neutral-50"
            >
              Отвори PDF
            </a>
          )}
        </section>

        <section className="space-y-6">
          <OcrPanel
            documentId={id}
            storagePath={document.storage_path}
            mimeType={document.mime_type}
            extractedText={document.extracted_text}
            autoStart={Boolean(query.uploaded) && document.extraction_status === "pending"}
          />
          {!confirmed ? (
            <>
              {/* Keyed by the text, so a reading that finishes after the page
                  loaded fills the form in instead of leaving it empty. */}
              <ReviewForm
                key={document.extracted_text?.length ?? 0}
                documentId={id}
                parsed={parsed}
                current={document}
                existingItems={items.length}
                defaultReminderDays={settings.defaultReminderDays}
              />
              <ConfirmDeleteButton
                action={deleteWarrantyDocument.bind(null, id)}
                confirmMessage="Да изтрия ли документа? Продуктите от него остават, но без документ."
              />
            </>
          ) : (
          <div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            <dt className="text-neutral-500">Вид</dt>
            <dd>{DOCUMENT_TYPE_LABELS[document.document_type]}</dd>
            <dt className="text-neutral-500">Магазин</dt>
            <dd>{document.merchant ?? "—"}</dd>
            <dt className="text-neutral-500">Дата на покупка</dt>
            <dd>{formatDate(document.purchase_date)}</dd>
            <dt className="text-neutral-500">Номер</dt>
            <dd>{document.document_number ?? "—"}</dd>
            <dt className="text-neutral-500">Обща сума</dt>
            <dd>{formatMoney(document.total_amount, document.currency)}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <Link href={`/warranties/documents/${id}/edit`} className="text-sm font-medium underline">
              Редактирай
            </Link>
            <ConfirmDeleteButton
              action={deleteWarrantyDocument.bind(null, id)}
              confirmMessage="Да изтрия ли документа? Продуктите от него остават, но без документ."
            />
          </div>
          </div>
          )}
        </section>
      </div>

      <section className="mt-10">
        <div className="flex flex-wrap items-center gap-4">
          <h2 className="min-w-0 flex-1 text-lg font-semibold">Продукти от този документ</h2>
          <Link
            href={`/warranties/items/new?document=${id}`}
            className="inline-flex min-h-10 items-center rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-700"
          >
            + Добави продукт
          </Link>
        </div>
        <div className="mt-3">
          {items.length === 0 ? (
            <p className="text-sm text-neutral-500">Още няма продукти.</p>
          ) : (
            <ItemsTable items={items} today={todayIso()} />
          )}
        </div>
      </section>
    </div>
  );
}
