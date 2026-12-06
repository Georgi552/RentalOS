"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveDocumentExtraction } from "@/app/(warranties)/warranties/actions";
import { createClient } from "@/lib/supabase/client";
import { WARRANTY_BUCKET } from "@/lib/warranties/documents";
import type { ReadProgress, ReadResult } from "@/lib/warranties/ocr/read-document";

function describe(progress: ReadProgress | null) {
  if (!progress) return "Подготовка...";
  switch (progress.stage) {
    case "pdf-text":
      return "Проверявам дали PDF файлът съдържа текст...";
    case "loading":
      return "Зареждам разпознаването (първия път отнема по-дълго)...";
    case "rendering":
      return `Подготвям страница ${progress.page} от ${progress.pages}...`;
    case "recognizing":
      return progress.pages > 1
        ? `Разпознавам страница ${progress.page} от ${progress.pages}...`
        : "Разпознавам текста...";
  }
}

function percent(progress: ReadProgress | null) {
  if (!progress || progress.stage !== "recognizing") return null;
  const done = (progress.page - 1 + progress.progress) / progress.pages;
  return Math.round(done * 100);
}

// Reads the stored file in the browser and keeps the text. The file comes back
// from Storage through the signed-in client, so the storage policies decide
// whether it can be read at all.
export function OcrPanel({
  documentId,
  storagePath,
  mimeType,
  extractedText,
  autoStart,
}: {
  documentId: string;
  storagePath: string;
  mimeType: string;
  extractedText: string | null;
  autoStart: boolean;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ReadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReadResult | null>(null);
  const started = useRef(false);

  const run = useCallback(async () => {
    setRunning(true);
    setError(null);
    setProgress(null);
    try {
      const supabase = createClient();
      const { data: file, error: downloadError } = await supabase.storage
        .from(WARRANTY_BUCKET)
        .download(storagePath);
      if (downloadError || !file) {
        throw new Error(downloadError?.message ?? "Файлът не може да бъде изтеглен.");
      }

      const { readDocument } = await import("@/lib/warranties/ocr/read-document");
      const read = await readDocument(file, mimeType, setProgress);
      setResult(read);

      const saved = await saveDocumentExtraction(documentId, {
        text: read.text,
        failed: read.text.trim().length === 0,
      });
      if (!saved.ok) throw new Error(saved.error);
      router.refresh();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(message);
      // A failure is recorded too, so the list shows which documents need
      // entering by hand. Best effort: the person already sees the error.
      await saveDocumentExtraction(documentId, { text: "", failed: true }).catch(() => {});
    } finally {
      setRunning(false);
    }
  }, [documentId, storagePath, mimeType, router]);

  // Straight after an upload the reading starts by itself. The ref keeps React's
  // double-invoked effects in development from reading the file twice.
  useEffect(() => {
    if (autoStart && !started.current) {
      started.current = true;
      void run();
    }
  }, [autoStart, run]);

  const text = result?.text ?? extractedText;
  const pct = percent(progress);

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="min-w-0 flex-1 text-sm font-semibold">Разчитане на текста</h2>
        <button
          type="button"
          onClick={() => void run()}
          disabled={running}
          className="inline-flex min-h-9 items-center rounded-md border border-neutral-300 px-3 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50"
        >
          {running ? "Разчитам..." : text ? "Разчети отново" : "Разчети документа"}
        </button>
      </div>

      {running && (
        <div className="mt-3" role="status" aria-live="polite">
          <p className="text-sm text-neutral-600">{describe(progress)}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-neutral-100">
            <div
              className={`h-full rounded-full bg-brand-500 transition-all ${pct === null ? "w-1/3 animate-pulse" : ""}`}
              style={pct === null ? undefined : { width: `${pct}%` }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          Разчитането не успя: {error}. Данните могат да се въведат ръчно.
        </p>
      )}

      {!running && result && (
        <p className="mt-3 text-xs text-neutral-500">
          {result.method === "pdf-text"
            ? "Текстът е взет директно от PDF файла."
            : `Разпознат от изображение${result.confidence !== null ? `, увереност ${result.confidence}%` : ""}.`}
          {result.skippedPages > 0 && ` Прочетени са първите ${result.pages} страници, ${result.skippedPages} са пропуснати.`}
          {result.text.trim() === "" && " Не беше открит текст — въведи данните ръчно."}
        </p>
      )}

      {text && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-neutral-600">Разчетен текст</summary>
          <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-neutral-50 p-3 text-xs whitespace-pre-wrap">
            {text}
          </pre>
        </details>
      )}

      {!text && !running && !error && (
        <p className="mt-2 text-xs text-neutral-500">
          Разпознаването става в браузъра ти — документът не се изпраща никъде.
        </p>
      )}
    </section>
  );
}
