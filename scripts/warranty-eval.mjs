#!/usr/bin/env node
// Measures the receipt parser against real documents.
//
//   node --experimental-strip-types scripts/warranty-eval.mjs [folder]
//
// Folder (default samples/warranties, gitignored - real receipts carry
// personal data) holds, per document:
//
//   <name>.txt            the text OCR read off it, as the app stores it
//   <name>.expected.json  what a person reads off the paper, e.g.
//     { "merchant": "ТЕХНИКА ЕООД", "purchaseDate": "2026-11-14",
//       "totalAmount": "202.90", "currency": "EUR",
//       "warrantyMonths": 24, "items": 2 }
//
// Any key may be left out; it is then not scored. merchant matches when one
// contains the other, ignoring case and punctuation. warrantyMonths null means
// "the document states none" and is scored too - reporting a period that is
// not there is the error that matters most.

import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { parseReceipt } from "../lib/warranties/parse-receipt.ts";

const folder = process.argv[2] ?? join(import.meta.dirname, "..", "samples", "warranties");
if (!existsSync(folder)) {
  console.error(`No folder ${folder}`);
  process.exit(1);
}

const norm = (s) => String(s ?? "").toUpperCase().replace(/[^\p{L}\d]+/gu, " ").trim();
const fields = ["merchant", "purchaseDate", "totalAmount", "currency", "warrantyMonths", "items"];
const score = Object.fromEntries(fields.map((f) => [f, { right: 0, total: 0 }]));
const rows = [];

for (const file of readdirSync(folder).filter((f) => f.endsWith(".txt")).sort()) {
  const base = file.slice(0, -4);
  const expectedPath = join(folder, `${base}.expected.json`);
  if (!existsSync(expectedPath)) continue;
  const expected = JSON.parse(readFileSync(expectedPath, "utf8"));
  const got = parseReceipt(readFileSync(join(folder, file), "utf8"));
  const wrong = [];
  for (const field of fields) {
    if (!(field in expected)) continue;
    let ok;
    if (field === "merchant") {
      const a = norm(got.merchant), b = norm(expected.merchant);
      ok = Boolean(a && b && (a.includes(b) || b.includes(a)));
    } else if (field === "items") ok = got.items.length === expected.items;
    else ok = String(got[field]) === String(expected[field]);
    score[field].total++;
    if (ok) score[field].right++;
    else wrong.push(`${field}: got ${field === "items" ? got.items.length : JSON.stringify(got[field])}, want ${JSON.stringify(expected[field])}`);
  }
  rows.push({ base, wrong });
}

if (rows.length === 0) {
  console.log(`No <name>.txt with <name>.expected.json in ${folder}`);
  process.exit(0);
}

for (const { base, wrong } of rows) {
  console.log(`${wrong.length ? "✗" : "✓"} ${base}${wrong.length ? `\n    ${wrong.join("\n    ")}` : ""}`);
}
console.log(`\n${rows.length} documents`);
for (const field of fields) {
  const { right, total } = score[field];
  if (total) console.log(`  ${field.padEnd(15)} ${right}/${total}  ${Math.round((100 * right) / total)}%`);
}
