// Reading purchase details out of receipt text.
//
// The fixtures are written by hand to look like what OCR actually returns -
// Latin look-alikes in Cyrillic words, stray symbols, numbers with spaces -
// because that is the input the parser meets. None is a real person's
// document: the real ones stay in samples/, which is never committed.
//
// The rule asserted most carefully is the one from the brief: a warranty
// period is reported only when the document states one.

import { section, equals, ok, fail } from "./helpers/assert.mjs";
import { parseReceipt, keywordForm } from "../lib/warranties/parse-receipt.ts";

export const name = "receipt parser";

const TODAY = "2026-12-06";

function check(label, parsed, expected) {
  for (const [key, value] of Object.entries(expected)) {
    const actual = key === "items" ? JSON.stringify(parsed.items) : parsed[key];
    const want = key === "items" ? JSON.stringify(value) : value;
    equals(`${label}: ${key}`, actual, want);
  }
}

export async function run() {
  section("look-alike letters are read as Cyrillic for keywords");
  equals("PECTO", keywordForm("PECTO"), "РЕСТО");
  equals("a mixed word", keywordForm("ОБЩA CУMA"), "ОБЩА СУМА");

  section("a fiscal receipt as OCR returns it");
  // Tesseract's real output for a generated receipt (phase 3): ЕИК came back
  // as EMK, № as Nt, РЕСТО as PECTO and the VAT group Б as B.
  const ocr = `ТЕХНИКА ЕООД
гр. София, бул. Витоша 100
EMK 123456789
300C Nt BG123456789
ПРАХОСМУКАЧКА MODEL X200
1 x 189,90 = 189,90 B
УДЪЛЖИТЕЛ USB 2M
2 x 6,50 = 13,00 B
ОБЩА СУМА 202,90 EUR
В БРОЙ 210,00 EUR
PECTO 7,10 EUR
Гаранция 24 месеца
0012 14.11.2026 18:42:07
ФИСКАЛЕН БОН`;
  check("fiscal receipt", parseReceipt(ocr, TODAY), {
    documentType: "receipt",
    merchant: "ТЕХНИКА ЕООД",
    merchantId: "123456789",
    purchaseDate: "2026-11-14",
    currency: "EUR",
    totalAmount: "202.90",
    items: [
      { name: "ПРАХОСМУКАЧКА MODEL X200", quantity: 1, price: "189.90" },
      { name: "УДЪЛЖИТЕЛ USB 2M", quantity: 2, price: "6.50" },
    ],
    warrantyMonths: 24,
  });

  section("one product per line, currency on the line below, years");
  const market = `СУПЕРМАРКЕТ ЕООД
гр. Пловдив, ул. Главна 1
ЕИК: 987654321
КАФЕМАШИНА ДЕЛУКС 79,99 Б
ТОСТЕР 24,99 Б
ОБЩА СУМА 104,98
EUR
ГАРАНЦИЯ: 2 ГОДИНИ
05.10.2026 10:15
ФИСКАЛЕН БОН`;
  check("supermarket", parseReceipt(market, TODAY), {
    merchant: "СУПЕРМАРКЕТ ЕООД",
    purchaseDate: "2026-10-05",
    currency: "EUR",
    totalAmount: "104.98",
    items: [
      { name: "КАФЕМАШИНА ДЕЛУКС", quantity: 1, price: "79.99" },
      { name: "ТОСТЕР", quantity: 1, price: "24.99" },
    ],
    warrantyMonths: 24,
  });

  section("both currencies on the total line: the euro figure is taken");
  const dual = `МАГАЗИН АД
ЕИК 111222333
ЧАЙНИК 104,97 Б
ОБЩА СУМА 205,30 лв. 104,97 €
20.07.2026 09:01:44`;
  check("dual currency", parseReceipt(dual, TODAY), {
    totalAmount: "104.97",
    currency: "EUR",
    purchaseDate: "2026-07-20",
  });

  section("an invoice: seller after its label, no guessed products");
  const invoice = `ФАКТУРА № 0000123456 / 03.09.2026
ОРИГИНАЛ
Доставчик Компютри БГ ООД
Идент. № 201234567
Получател Иван Петров
Лаптоп ProBook 450 1 бр. 1149,00
Сума за плащане: 1 149,00 EUR
Гаранционен срок: 24 месеца`;
  const parsedInvoice = parseReceipt(invoice, TODAY);
  check("invoice", parsedInvoice, {
    documentType: "invoice",
    merchant: "Компютри БГ ООД",
    merchantId: "201234567",
    documentNumber: "0000123456",
    purchaseDate: "2026-09-03",
    totalAmount: "1149.00",
    currency: "EUR",
    items: [],
    warrantyMonths: 24,
  });

  section("no warranty is ever assumed");
  const plain = `КНИЖАРНИЦА ООД
ЕИК 555666777
ТЕТРАДКА 2,40 Б
ОБЩО 2,40 EUR
01.12.2026 12:00`;
  const p = parseReceipt(plain, TODAY);
  equals("a purchase date is found", p.purchaseDate, "2026-12-01");
  equals("but no period", p.warrantyMonths, null);
  equals("and its confidence says so", p.confidence.warranty, "missing");

  section("dates that cannot be a purchase are ignored");
  const dates = `ФИРМА ЕООД
Валидно до 31.12.2027
ДАТА: 15.11.26
ОБЩА СУМА 10,00`;
  const d = parseReceipt(dates, TODAY);
  equals("the future date is skipped, the two-digit year read", d.purchaseDate, "2026-11-15");
  equals("a 2026 date with no currency printed means EUR", d.currency, "EUR");

  section("change and cash are never the total");
  const change = `МАГАЗИН ЕООД
ЕИК 123123123
ЛАМПА 15,00 Б
В БРОЙ 20,00
РЕСТО 5,00
ОБЩА СУМА 15,00 EUR`;
  equals("total", parseReceipt(change, TODAY).totalAmount, "15.00");

  section("nothing readable gives nothing, not guesses");
  const empty = parseReceipt("~~ ,, .. ||", TODAY);
  if (!empty.merchant && !empty.totalAmount && !empty.purchaseDate && empty.items.length === 0) {
    ok("all fields empty");
  } else fail("all fields empty", JSON.stringify(empty));
}
