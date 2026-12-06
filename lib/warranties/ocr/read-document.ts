// Reads the text out of a receipt or invoice, entirely in the browser. Nothing
// is sent anywhere: no paid API, no third-party CDN. The engine and the
// language models are served from this app (scripts/copy-ocr-assets.mjs).
//
// 1. A PDF that carries its own text is read directly - exact and instant.
// 2. A scanned PDF has its first pages drawn to a canvas and recognised.
// 3. A photo is turned upright, scaled down, and recognised.
//
// Both libraries are imported only when reading starts, so a page that never
// reads a document never downloads them. Tesseract runs in its own web worker,
// so the page stays responsive while it works.

export const MAX_PDF_PAGES = 5;

// A phone photo is often 4000px wide. Tesseract gains nothing past roughly
// 300 dpi on a receipt, and takes several times longer on the full image.
const MAX_IMAGE_SIDE = 2400;
// PDF pages are drawn at twice their nominal size: about 144 dpi for A4,
// enough for printed text.
const PDF_RENDER_SCALE = 2;
// Fewer letters than this on every page means the PDF has no real text layer -
// a scan with, at most, a stray header.
const MIN_TEXT_LETTERS = 30;

export type ReadProgress =
  | { stage: "loading" }
  | { stage: "pdf-text" }
  | { stage: "rendering"; page: number; pages: number }
  | { stage: "recognizing"; page: number; pages: number; progress: number };

export type ReadResult = {
  text: string;
  method: "pdf-text" | "ocr";
  pages: number;
  // Pages the document has beyond MAX_PDF_PAGES, which were not read.
  skippedPages: number;
  // Tesseract's mean word confidence, 0-100. Null for a text-layer PDF.
  confidence: number | null;
};

function letters(text: string) {
  return (text.match(/\p{L}/gu) ?? []).length;
}

export async function readDocument(
  file: Blob,
  mimeType: string,
  onProgress: (progress: ReadProgress) => void,
): Promise<ReadResult> {
  if (mimeType === "application/pdf") return readPdf(file, onProgress);
  if (mimeType.startsWith("image/")) {
    const canvas = await imageToCanvas(file);
    const { text, confidence } = await recognize([canvas], onProgress);
    return { text, method: "ocr", pages: 1, skippedPages: 0, confidence };
  }
  throw new Error(`Не мога да разчета файл от вида ${mimeType}.`);
}

async function readPdf(file: Blob, onProgress: (p: ReadProgress) => void): Promise<ReadResult> {
  onProgress({ stage: "pdf-text" });
  const { getDocumentProxy, extractText } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const total = pdf.numPages;
  const pages = Math.min(total, MAX_PDF_PAGES);

  const { text } = await extractText(pdf, { mergePages: false });
  const read = text.slice(0, pages);
  if (read.some((page) => letters(page) >= MIN_TEXT_LETTERS)) {
    return {
      text: read.join("\n\n").trim(),
      method: "pdf-text",
      pages,
      skippedPages: total - pages,
      confidence: null,
    };
  }

  const canvases: HTMLCanvasElement[] = [];
  for (let n = 1; n <= pages; n++) {
    onProgress({ stage: "rendering", page: n, pages });
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Браузърът не позволи рисуване на страницата.");
    // White first: a transparent page reads as black to the recogniser.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    canvases.push(canvas);
  }

  const { text: ocrText, confidence } = await recognize(canvases, onProgress);
  return { text: ocrText, method: "ocr", pages, skippedPages: total - pages, confidence };
}

async function imageToCanvas(file: Blob) {
  // from-image applies the EXIF rotation, so a phone photo taken sideways is
  // read the right way up.
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Браузърът не позволи обработка на снимката.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

async function recognize(
  images: HTMLCanvasElement[],
  onProgress: (p: ReadProgress) => void,
): Promise<{ text: string; confidence: number }> {
  onProgress({ stage: "loading" });
  const { createWorker, OEM } = await import("tesseract.js");

  let current = 1;
  const origin = window.location.origin;
  const worker = await createWorker(["bul", "eng"], OEM.LSTM_ONLY, {
    workerPath: `${origin}/ocr/worker.min.js`,
    corePath: `${origin}/ocr/core`,
    langPath: `${origin}/ocr/lang`,
    // The models are kept in IndexedDB after the first download.
    logger: (message) => {
      if (message.status === "recognizing text") {
        onProgress({
          stage: "recognizing",
          page: current,
          pages: images.length,
          progress: message.progress,
        });
      }
    },
  });

  try {
    const texts: string[] = [];
    const confidences: number[] = [];
    for (const image of images) {
      const { data } = await worker.recognize(image);
      texts.push(data.text.trim());
      confidences.push(data.confidence);
      current++;
    }
    const confidence = confidences.reduce((a, b) => a + b, 0) / confidences.length;
    return { text: texts.join("\n\n").trim(), confidence: Math.round(confidence) };
  } finally {
    await worker.terminate();
  }
}
