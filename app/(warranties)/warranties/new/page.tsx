import Link from "next/link";
import { WarrantyUploadForm } from "@/components/warranties/upload-form";
import { requireWarrantyUser } from "@/lib/warranties/auth";

export const metadata = { title: "Добави документ" };

export default async function NewWarrantyDocumentPage() {
  const { user } = await requireWarrantyUser();

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Добави документ</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Касова бележка, фактура или гаранционна карта.
      </p>
      <WarrantyUploadForm userId={user.id} />
      <p className="mt-8 text-sm text-neutral-500">
        Нямаш документ?{" "}
        <Link href="/warranties/items/new" className="font-medium text-neutral-900 underline">
          Въведи покупката ръчно
        </Link>
      </p>
    </div>
  );
}
