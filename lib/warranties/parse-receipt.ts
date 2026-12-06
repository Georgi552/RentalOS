// Turns the text read off a receipt or invoice into purchase details.
//
// Rules and regular expressions only: no model, no service, nothing that costs
// per document. What it returns is a SUGGESTION for a form a person checks;
// nothing here is written to the database without that person confirming it.
//
// Self-contained on purpose - no runtime imports - so the tests can load this
// file straight into Node without the app's build.
//
// Two things about the input shape everything below:
//
// - OCR returns short capitalised words in Latin as often as in Cyrillic:
//   РЕСТО comes back as PECTO, Б as B, ЕИК as EMK. Keywords are therefore
//   matched against a copy of each line with Latin look-alikes mapped to
//   Cyrillic, while names keep their own letters - MODEL X200 must stay Latin.
//
// - A warranty is reported only when the document states one. A purchase date
//   alone never implies a period (WARRANTIES_PLAN.md, section 5).

export type Confidence = "found" | "guessed" | "missing";

export type ParsedLine = {
  name: string;
  quantity: number;
  // Unit price, exact decimal string.
  price: string | null;
};

export type ParsedReceipt = {
  documentType: "receipt" | "invoice" | "warranty_card" | null;
  merchant: string | null;
  merchantId: string | null; // ЕИК / Булстат
  purchaseDate: string | null; // YYYY-MM-DD
  documentNumber: string | null;
  currency: "EUR" | "BGN" | null;
  totalAmount: string | null;
  items: ParsedLine[];
  // Months, only when the document itself states a warranty period.
  warrantyMonths: number | null;
  warrantyText: string | null; // the line it was read from
  confidence: Record<
    "documentType" | "merchant" | "purchaseDate" | "documentNumber" | "currency" | "totalAmount" | "items" | "warranty",
    Confidence
  >;
};

// ---------------------------------------------------------------------------
// Normalising
// ---------------------------------------------------------------------------

const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: "А", B: "В", C: "С", E: "Е", H: "Н", K: "К", M: "М", O: "О", P: "Р", T: "Т", X: "Х", Y: "У",
  a: "а", c: "с", e: "е", o: "о", p: "р", x: "х", y: "у",
};

const CYRILLIC = /[Ѐ-ӿ]/;

// For matching keywords only: every look-alike Latin letter becomes Cyrillic
// and the whole line is upper-cased.
export function keywordForm(line: string) {
  return line.replace(/[ABCEHKMOPTXYacepoxy]/g, (ch) => LATIN_TO_CYRILLIC[ch]).toUpperCase();
}

// For names shown to the person: a word that is already part Cyrillic gets its
// stray Latin look-alikes fixed (ПРАХОСМУKАЧКА); a word wholly in Latin is left
// alone, because it may really be Latin (MODEL X200, USB).
function fixMixedWords(text: string) {
  return text.replace(/\S+/g, (word) =>
    CYRILLIC.test(word) ? word.replace(/[ABCEHKMOPTXYacepoxy]/g, (ch) => LATIN_TO_CYRILLIC[ch]) : word,
  );
}

function lines(text: string) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .filter((line) => line.length > 0);
}

// ---------------------------------------------------------------------------
// Amounts and dates
// ---------------------------------------------------------------------------

// 1 234,56 / 1234.56 / 1.234,56 - always exactly two decimals, which is what
// separates an amount from a quantity like 1.000 or a code.
const AMOUNT = /(\d{1,3}(?:[ . ]\d{3})+|\d+)[.,](\d{2})(?!\d)/g;

export function normaliseAmount(whole: string, cents: string) {
  const digits = whole.replace(/[ . ]/g, "").replace(/^0+(?=\d)/, "");
  return `${digits}.${cents}`;
}

function amountsIn(line: string): string[] {
  return [...line.matchAll(AMOUNT)].map((m) => normaliseAmount(m[1], m[2]));
}

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const DATE = /(?<!\d)(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)|(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g;

function datesIn(line: string, today: string): string[] {
  const found: string[] = [];
  for (const m of line.matchAll(DATE)) {
    let iso: string;
    if (m[4]) iso = `${m[4]}-${m[5]}-${m[6]}`;
    else {
      const year = m[3].length === 2 ? `20${m[3]}` : m[3];
      iso = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    }
    // A purchase is not in the future and not before this century.
    if (isDate(iso) && iso >= "2000-01-01" && iso <= today) found.push(iso);
  }
  return found;
}

// ---------------------------------------------------------------------------
// The parser
// ---------------------------------------------------------------------------

const COMPANY_FORM = /(^|\s)(ЕООД|ООД|ЕАД|АД|ЕТ|СД|КД|КДА|LTD|GMBH)(\s|\.|,|$)/;
// Lines that carry a total, best first. Matched against keywordForm.
const TOTAL_KEYWORDS: RegExp[] = [
  /СУМА ЗА ПЛАЩАНЕ|ДЪЛЖИМА СУМА|ЗА ПЛАЩАНЕ/,
  /ОБЩА СУМА|ОБЩА СТОЙНОСТ/,
  /ВСИЧКО|ОБЩО|ТОТАL\b/,
];
// Lines that are never a product and never the total.
const NOT_A_PRODUCT = /ОБЩА|ОБЩО|ВСИЧКО|СУМА|ДДС|В БРОЙ|РЕСТО|КАРТА|ПЛАТЕН|ПЛАЩАНЕ|ОТСТЪПКА|ЕИК|ЗДДС|ФИСКАЛ|БОН|КАСИЕР|ОПЕРАТОР|УНП|ТЪРГОВЕЦ|ГАРАНЦ|БЛАГОДАРИМ|АРТИКУЛ|КОЛИЧ|ЦЕНА|СТОЙНОСТ|ДАТА|ЧАС|ТЕЛ\b|АДРЕС|ГР\.|БУЛ\.|УЛ\./;
const VAT_GROUP = /\s[АБВГABГ*]$/;
const QTY_LINE = /^(\d+(?:[.,]\d{1,3})?)\s*[xхXХ×*]\s*(\d+[.,]\d{2})(?:\s*=?\s*(\d+[.,]\d{2}))?(?:\s*[АБВГAB*])?$/;

export function parseReceipt(text: string, today = new Date().toISOString().slice(0, 10)): ParsedReceipt {
  const all = lines(text);
  const keyed = all.map(keywordForm);
  const joined = keyed.join("\n");

  // --- document type ------------------------------------------------------
  let documentType: ParsedReceipt["documentType"] = null;
  if (/ГАРАНЦИОННА КАРТА/.test(joined)) documentType = "warranty_card";
  else if (/ФАКТУРА|INVOICE/.test(joined)) documentType = "invoice";
  else if (/ФИСКАЛЕН|КАСОВ|СТОРНО|БОН\b/.test(joined)) documentType = "receipt";

  // --- merchant -----------------------------------------------------------
  let merchant: string | null = null;
  let merchantConfidence: Confidence = "missing";
  // An invoice names the seller after a label.
  for (let i = 0; i < keyed.length && !merchant; i++) {
    const label = keyed[i].match(/^(ДОСТАВЧИК|ПРОДАВАЧ|ИЗДАТЕЛ)\s*[:\-]?\s*(.*)$/);
    if (label) {
      const rest = all[i].slice(all[i].length - label[2].length).trim();
      merchant = rest || all[i + 1] || null;
      if (merchant) merchantConfidence = "found";
    }
  }
  // A receipt prints the trading company at the top.
  if (!merchant) {
    const top = Math.min(all.length, 8);
    for (let i = 0; i < top; i++) {
      if (COMPANY_FORM.test(keyed[i])) {
        merchant = all[i];
        merchantConfidence = "found";
        break;
      }
    }
  }
  if (!merchant) {
    const first = all.slice(0, 4).find((line, i) => {
      const k = keyed[all.indexOf(line, i)];
      return (line.match(/\p{L}/gu) ?? []).length >= 3 && !/ФИСКАЛ|ФАКТУРА|ОРИГИНАЛ|КАСОВ|БОН/.test(k);
    });
    if (first) {
      merchant = first;
      merchantConfidence = "guessed";
    }
  }
  if (merchant) merchant = fixMixedWords(merchant).replace(/^[^\p{L}\d"„]+|[^\p{L}\d."“]+$/gu, "").slice(0, 200) || null;

  const idMatch = joined.match(/(?:Е[ИМN]К|БУЛСТАТ|ИДЕНТ\.?\s*№?)\s*[:№N0ОO]*\s*(\d{9}(?:\d{4})?)(?!\d)/);
  const merchantId = idMatch ? idMatch[1] : null;

  // --- date ---------------------------------------------------------------
  let purchaseDate: string | null = null;
  let dateConfidence: Confidence = "missing";
  // Best: a date beside a time (the fiscal line) or after a date label.
  for (let i = 0; i < all.length && !purchaseDate; i++) {
    const found = datesIn(all[i], today);
    if (found.length && (/\d{1,2}:\d{2}/.test(all[i]) || /ДАТА/.test(keyed[i]))) {
      purchaseDate = found[0];
      dateConfidence = "found";
    }
  }
  if (!purchaseDate) {
    for (const line of all) {
      const found = datesIn(line, today);
      if (found.length) {
        purchaseDate = found[0];
        dateConfidence = "guessed";
        break;
      }
    }
  }

  // --- document number ----------------------------------------------------
  let documentNumber: string | null = null;
  const numberMatch =
    joined.match(/ФАКТУРА\s*(?:№|N[ОO°]?\.?|НОМЕР)?\s*[:.]?\s*(\d{6,})/) ??
    joined.match(/УНП\s*[:№]?\s*([A-ZА-Я0-9-]{8,})/) ??
    joined.match(/(?:БОН|БЕЛЕЖКА)\s*(?:№|N[ОO°]?\.?)\s*(\d{3,})/) ??
    joined.match(/№\s*(\d{6,})/);
  if (numberMatch) documentNumber = numberMatch[1];

  // --- total and currency -------------------------------------------------
  let totalAmount: string | null = null;
  let totalLine = -1;
  let totalConfidence: Confidence = "missing";
  for (const keyword of TOTAL_KEYWORDS) {
    for (let i = 0; i < keyed.length; i++) {
      if (!keyword.test(keyed[i]) || /ДДС|ДАН/.test(keyed[i]) && !/ОБЩА СУМА|ЗА ПЛАЩАНЕ/.test(keyed[i])) continue;
      const here = amountsIn(all[i]);
      const amounts = here.length ? here : i + 1 < all.length ? amountsIn(all[i + 1]) : [];
      if (amounts.length) {
        // The last figure on a total line is the total; earlier ones are tax
        // bases or the other currency printed first.
        totalAmount = amounts[amounts.length - 1];
        totalLine = here.length ? i : i + 1;
        totalConfidence = "found";
        break;
      }
    }
    if (totalAmount) break;
  }

  let currency: ParsedReceipt["currency"] = null;
  let currencyConfidence: Confidence = "missing";
  const near = totalLine >= 0 ? keyed.slice(Math.max(0, totalLine - 1), totalLine + 2).join(" ") : "";
  const say = (s: string) => (/ЕUR|EUR|€|ЕВРО/.test(s) ? "EUR" : /ЛВ|BGN|ВGN|ЛЕВА/.test(s) ? "BGN" : null);
  currency = say(near);
  if (currency) currencyConfidence = "found";
  else {
    currency = say(joined);
    if (currency) currencyConfidence = "guessed";
  }
  // During the 2025-2026 transition receipts print both currencies. When the
  // total line itself carries two figures, one per currency, take the euro one.
  if (totalLine >= 0) {
    const line = all[totalLine];
    const eur = line.match(/(\d[\d . ]*[.,]\d{2})\s*(?:EUR|€|ЕВРО|ЕUR)/i) ?? line.match(/(?:EUR|€)\s*(\d[\d . ]*[.,]\d{2})/i);
    if (eur && /ЛВ|BGN/i.test(keywordForm(line))) {
      const m = [...eur[1].matchAll(AMOUNT)][0];
      if (m) {
        totalAmount = normaliseAmount(m[1], m[2]);
        currency = "EUR";
        currencyConfidence = "found";
      }
    }
  }
  if (!currency && purchaseDate) {
    // The euro became the currency on 01.01.2026.
    currency = purchaseDate >= "2026-01-01" ? "EUR" : "BGN";
    currencyConfidence = "guessed";
  }

  // --- products -----------------------------------------------------------
  // Fiscal receipts print a product either on one line ending in a VAT group
  // letter, or as a name followed by "qty x price = amount". Invoices lay
  // products out in tables that OCR scrambles, so none are guessed there.
  const items: ParsedLine[] = [];
  if (documentType !== "invoice") {
    const end = totalLine >= 0 ? totalLine : all.length;
    // Products start after the header: the last line among the first ten that
    // carries a company or tax identifier.
    let start = 0;
    for (let i = 0; i < Math.min(10, end); i++) {
      if (/Е[ИМN]К|ЗДДС|БУЛСТАТ|ИН ПО ДДС|ДДС №/.test(keyed[i])) start = i + 1;
    }
    let pendingName: string | null = null;
    for (let i = start; i < end; i++) {
      const line = all[i];
      const k = keyed[i];
      if (/^[-=_*. ]{5,}$/.test(line)) {
        pendingName = null;
        continue;
      }
      const qty = line.match(QTY_LINE);
      if (qty) {
        if (pendingName) {
          items.push({
            name: pendingName,
            quantity: Math.max(1, Math.round(Number(qty[1].replace(",", ".")))),
            price: normaliseAmount(...(qty[2].split(/[.,]/) as [string, string])),
          });
          pendingName = null;
        }
        continue;
      }
      if (NOT_A_PRODUCT.test(k) || COMPANY_FORM.test(k)) {
        pendingName = null;
        continue;
      }
      const amounts = amountsIn(line);
      if (amounts.length && VAT_GROUP.test(line)) {
        const name = line.replace(AMOUNT, "").replace(VAT_GROUP, "").replace(/[\s=x×*]+$/, "").trim();
        if ((name.match(/\p{L}/gu) ?? []).length >= 2) {
          items.push({ name: fixMixedWords(name).slice(0, 200), quantity: 1, price: amounts[amounts.length - 1] });
        }
        pendingName = null;
        continue;
      }
      if (!amounts.length && (line.match(/\p{L}/gu) ?? []).length >= 3) {
        pendingName = fixMixedWords(line).slice(0, 200);
      } else {
        pendingName = null;
      }
    }
  }

  // --- warranty -----------------------------------------------------------
  let warrantyMonths: number | null = null;
  let warrantyText: string | null = null;
  for (let i = 0; i < keyed.length; i++) {
    if (!/ГАРАНЦ/.test(keyed[i]) && !/WARRANTY/i.test(all[i])) continue;
    // The period may be on the same line or the next one.
    const scope = `${keyed[i]} ${keyed[i + 1] ?? ""}`;
    const m = scope.match(/(\d{1,3})\s*(МЕСЕЦ\S*|МЕС\.?|М\.|ГОДИН\S*|ГОД\.?|Г\.|МОNТН\S*|УЕАR\S*)/);
    if (m) {
      const n = Number(m[1]);
      const years = /^(ГОД|Г\.|УЕАR)/.test(m[2]);
      const months = years ? n * 12 : n;
      if (months > 0 && months <= 600) {
        warrantyMonths = months;
        warrantyText = all[i];
        break;
      }
    }
  }

  return {
    documentType,
    merchant,
    merchantId,
    purchaseDate,
    documentNumber,
    currency,
    totalAmount,
    items,
    warrantyMonths,
    warrantyText,
    confidence: {
      documentType: documentType ? "found" : "missing",
      merchant: merchantConfidence,
      purchaseDate: dateConfidence,
      documentNumber: documentNumber ? "found" : "missing",
      currency: currencyConfidence,
      totalAmount: totalConfidence,
      items: items.length ? "found" : "missing",
      warranty: warrantyMonths !== null ? "found" : "missing",
    },
  };
}
