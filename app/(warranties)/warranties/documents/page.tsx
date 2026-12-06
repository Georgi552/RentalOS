import Link from "next/link";
import { Icon } from "@/components/icons";
import { Notice } from "@/components/warranties/notice";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { formatDate } from "@/lib/warranties/dates";
import {
  DOCUMENT_SELECT,
  DOCUMENT_TYPE_LABELS,
  type WarrantyDocument,
} from "@/lib/warranties/types";

export const metadata = { title: "Документи" };

export default async function WarrantyDocumentsPage({
  searchParams,
}: PageProps<"/warranties/documents">) {
  const { supabase } = await requireWarrantyUser();
  const { error: errorParam } = await searchParams;

  const { data, error } = await supabase
    .from("warranty_documents")
    .select(DOCUMENT_SELECT)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Не мога да заредя документите: ${error.message}`);
  const documents = (data ?? []) as unknown as WarrantyDocument[];

  return (
    <div>
      <div className="flex flex-wrap items-start gap-4">
        <h1 className="min-w-0 flex-1 text-3xl font-bold tracking-tight">Документи</h1>
        <Link
          href="/warranties/new"
          className="inline-flex min-h-10 items-center rounded-lg bg-neutral-900 px-4 text-sm font-semibold text-white hover:bg-neutral-700"
        >
          + Добави документ
        </Link>
      </div>
      <Notice tone="error" text={typeof errorParam === "string" ? errorParam : undefined} />

      {documents.length === 0 ? (
        <p className="mt-8 rounded-lg border border-dashed border-neutral-300 px-6 py-12 text-center text-sm text-neutral-500">
          Още няма качени документи.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white">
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
                    {DOCUMENT_TYPE_LABELS[doc.document_type]} · {formatDate(doc.purchase_date)} ·
                    качен {formatDate(doc.created_at.slice(0, 10))}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
