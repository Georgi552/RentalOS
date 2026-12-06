import { notFound } from "next/navigation";
import { WarrantyDocumentForm } from "@/components/warranties/document-form";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { DOCUMENT_SELECT, type WarrantyDocument } from "@/lib/warranties/types";
import { updateWarrantyDocument } from "../../../actions";

export const metadata = { title: "Редактирай документ" };

export default async function EditWarrantyDocumentPage({
  params,
}: PageProps<"/warranties/documents/[id]/edit">) {
  const { id } = await params;
  const { supabase } = await requireWarrantyUser();
  const { data } = await supabase.from("warranty_documents").select(DOCUMENT_SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();

  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-bold tracking-tight">Данни от документа</h1>
      <div className="mt-6">
        <WarrantyDocumentForm
          action={updateWarrantyDocument.bind(null, id)}
          document={data as unknown as WarrantyDocument}
        />
      </div>
    </div>
  );
}
