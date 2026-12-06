import { notFound } from "next/navigation";
import { WarrantyItemForm } from "@/components/warranties/item-form";
import { requireWarrantyUser } from "@/lib/warranties/auth";
import { ITEM_SELECT, type WarrantyItem } from "@/lib/warranties/types";
import { updateWarrantyItem } from "../../../actions";

export const metadata = { title: "Редактирай покупка" };

export default async function EditWarrantyItemPage({
  params,
}: PageProps<"/warranties/items/[id]/edit">) {
  const { id } = await params;
  const { supabase } = await requireWarrantyUser();
  const { data } = await supabase.from("warranty_items").select(ITEM_SELECT).eq("id", id).maybeSingle();
  if (!data) notFound();

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Редактирай покупка</h1>
      <WarrantyItemForm
        action={updateWarrantyItem.bind(null, id)}
        item={data as unknown as WarrantyItem}
        defaultReminderDays={(data as unknown as WarrantyItem).reminder_days}
        submitLabel="Запиши"
        cancelHref={`/warranties/items/${id}`}
      />
    </div>
  );
}
