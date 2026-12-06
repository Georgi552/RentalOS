"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { inputClass } from "@/components/form";
import { recordWarrantyDocument } from "@/app/(warranties)/warranties/actions";
import { createClient } from "@/lib/supabase/client";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  WARRANTY_BUCKET,
  formatBytes,
  warrantyStoragePath,
} from "@/lib/warranties/documents";
import { DOCUMENT_TYPE_LABELS } from "@/lib/warranties/types";

function checkFile(file: File): string | null {
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return "Допускаме само PDF или снимка (JPG, PNG, WEBP).";
  }
  if (file.size > MAX_UPLOAD_BYTES) return "Файлът е над 10 MB.";
  if (file.size === 0) return "Файлът изглежда празен.";
  return null;
}

export function WarrantyUploadForm({ userId }: { userId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // An object URL holds the file in memory until revoked: the old one goes
  // when another file is chosen, the last one when the page is left.
  const previewRef = useRef<string | null>(null);
  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
  }, []);

  function choose(next: File | null) {
    setError(null);
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;

    if (next) {
      const problem = checkFile(next);
      if (problem) {
        setError(problem);
        next = null;
      } else if (next.type.startsWith("image/")) {
        previewRef.current = URL.createObjectURL(next);
      }
    }
    setFile(next);
    setPreview(previewRef.current);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Избери файл.");
      return;
    }
    const problem = checkFile(file);
    if (problem) {
      setError(problem);
      return;
    }

    setBusy(true);
    setError(null);
    const documentType = String(new FormData(event.currentTarget).get("document_type") ?? "");

    // The file goes to Storage first, so a failed upload never leaves a row
    // pointing at a file that does not exist.
    const documentId = crypto.randomUUID();
    const storagePath = warrantyStoragePath(userId, documentId, file.name);
    const supabase = createClient();

    const { error: uploadError } = await supabase.storage
      .from(WARRANTY_BUCKET)
      .upload(storagePath, file, { contentType: file.type, upsert: false });

    if (uploadError) {
      setBusy(false);
      setError(`Качването не успя: ${uploadError.message}`);
      return;
    }

    const result = await recordWarrantyDocument({
      documentId,
      storagePath,
      fileName: file.name,
      mimeType: file.type,
      fileSize: file.size,
      documentType,
    });

    if (!result.ok) {
      // Do not leave an orphan file behind if the record could not be saved.
      await supabase.storage.from(WARRANTY_BUCKET).remove([storagePath]);
      setBusy(false);
      setError(result.error);
      return;
    }

    router.push(`/warranties/documents/${documentId}?uploaded=1`);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 max-w-xl space-y-5">
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          choose(event.dataTransfer.files?.[0] ?? null);
        }}
        className={`rounded-xl border-2 border-dashed px-6 py-8 text-center ${
          dragging ? "border-brand-500 bg-brand-50" : "border-neutral-300"
        }`}
      >
        {/* The browser's own picker speaks the browser's language, so the real
            input stays underneath, visually hidden but focusable. */}
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,image/jpeg,image/png,image/webp"
          onChange={(event) => choose(event.currentTarget.files?.[0] ?? null)}
          className="sr-only"
          id="warranty-file"
        />
        <p className="text-sm text-neutral-600">Плъзни файла тук или</p>
        <label
          htmlFor="warranty-file"
          className="mt-2 inline-flex min-h-10 cursor-pointer items-center rounded-md bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-700"
        >
          Избери файл
        </label>
        <p className="mt-2 text-xs text-neutral-500">PDF или снимка, до 10 MB.</p>
      </div>

      {file && (
        <div className="flex flex-wrap items-start gap-4 rounded-xl border border-neutral-200 bg-white p-4">
          {preview ? (
            // A local object URL: next/image cannot optimise it.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="max-h-64 max-w-full rounded-md border border-neutral-200" />
          ) : (
            <span className="grid h-16 w-14 place-items-center rounded-md bg-neutral-100 text-xs font-semibold text-neutral-500">
              PDF
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-neutral-500">{formatBytes(file.size)}</p>
            <button
              type="button"
              onClick={() => {
                choose(null);
                if (inputRef.current) inputRef.current.value = "";
              }}
              className="mt-2 text-sm text-neutral-500 hover:text-neutral-900 hover:underline"
            >
              Друг файл
            </button>
          </div>
        </div>
      )}

      <label className="block">
        <span className="text-sm font-medium">Вид документ</span>
        <select name="document_type" defaultValue="receipt" className={inputClass}>
          {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <p className="text-xs text-neutral-500">
        След качването текстът се разчита автоматично, в браузъра ти — документът не
        се изпраща към външни услуги. После въвеждаш покупката и продуктите.
      </p>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={busy || !file}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          {busy ? "Качване..." : "Качи"}
        </button>
        <Link href="/warranties" className="text-sm text-neutral-500 hover:text-neutral-900">
          Отказ
        </Link>
      </div>
    </form>
  );
}
