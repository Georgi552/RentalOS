import { requireUser } from "@/lib/auth";
import { WARRANTY_BUCKET } from "@/lib/warranties/documents";

// Files are never public. Each view mints a signed URL that lives for a minute.
//
// The look-up is not scoped here: the policy on warranty_documents decides
// which row is visible and the policy on storage.objects whether a URL is
// issued at all, so somebody else's id finds nothing on either side.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase } = await requireUser();

  const { data: document } = await supabase
    .from("warranty_documents")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();

  if (!document) return new Response("Документът не е намерен.", { status: 404 });

  const { data: signed, error } = await supabase.storage
    .from(WARRANTY_BUCKET)
    .createSignedUrl(document.storage_path, 60);

  if (error || !signed) {
    return new Response(error?.message ?? "Не мога да създам връзка към файла.", { status: 502 });
  }

  return Response.redirect(signed.signedUrl, 302);
}
