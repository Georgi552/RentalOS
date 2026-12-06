import { safeFileName } from "@/lib/documents";

// The same limits as rental documents, read from the same place so the two
// cannot drift. The bucket is this module's own (migration 0030).
export { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, formatBytes, safeFileName } from "@/lib/documents";

export const WARRANTY_BUCKET = "warranty-documents";

// <user_id>/<document id>/<file name>. The storage policies check the first
// segment against auth.uid(), so the prefix is what keeps files private.
export function warrantyStoragePath(userId: string, documentId: string, fileName: string) {
  return `${userId}/${documentId}/${safeFileName(fileName)}`;
}
