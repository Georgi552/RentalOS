#!/usr/bin/env node
// Copies what the in-browser OCR needs from node_modules into public/ocr, so it
// is served from this app's own origin and never fetched from a third-party
// CDN at recognition time.
//
// Runs before `next dev` and `next build` (predev / prebuild). The files are
// generated, about 16 MB, and gitignored: the versions are pinned by
// package-lock.json, so the copy is reproducible without committing binaries.
//
//   public/ocr/worker.min.js          tesseract.js web worker
//   public/ocr/core/*-lstm.wasm.js     the engine, LSTM builds only (we run OEM 1)
//   public/ocr/lang/{bul,eng}.traineddata.gz   best_int models

import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = join(root, "node_modules");
const out = join(root, "public", "ocr");

const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  // getCore.js picks one of these by what the browser supports.
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "core/tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "core/tesseract-core-simd-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "core/tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["@tesseract.js-data/bul/4.0.0_best_int/bul.traineddata.gz", "lang/bul.traineddata.gz"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
];

for (const [from, to] of files) {
  const source = join(modules, from);
  if (!existsSync(source)) {
    console.error(`copy-ocr-assets: missing ${from} - run npm install`);
    process.exit(1);
  }
  const target = join(out, to);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(source, target);
}

console.log(`copy-ocr-assets: ${files.length} files in public/ocr`);
