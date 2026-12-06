import { notFound } from "next/navigation";
import { WarrantyItemForm } from "@/components/warranties/item-form";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { loadWarrantySettings } from "@/lib/warranties/settings";
import { createWarrantyItem } from "../../actions";

export const metadata = { title: "Добави покупка" };

// With ?document=<id> the product is added to that document and takes its shop,
// date and currency as a starting point.
export default async function NewWarrantyItemPage({
  searchParams,
}: PageProps<"/warranties/items/new">) {
  const { document: documentParam } = await searchParams;
  const documentId = typeof documentParam === "string" ? documentParam : null;
  const { supabase, user } = await requireWarrantyUser();
  const settings = await loadWarrantySettings(supabase, user.id);

  let defaults: { merchant: string | null; purchase_date: string | null; currency: string } | undefined;
  if (documentId) {
    const { data } = await supabase
      .from("warranty_documents")
      .select("merchant, purchase_date, currency")
      .eq("id", documentId)
      .maybeSingle();
    if (!data) notFound();
    defaults = data;
  }

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Добави покупка</h1>
      <WarrantyItemForm
        action={createWarrantyItem.bind(null, documentId)}
        defaults={defaults}
        defaultReminderDays={settings.defaultReminderDays}
        submitLabel="Запиши"
        cancelHref={documentId ? `/warranties/documents/${documentId}` : "/warranties/items"}
      />
    </div>
  );
}
