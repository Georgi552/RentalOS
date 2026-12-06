"use client";

import { useState, useTransition } from "react";
import { inputClass } from "@/components/form";
import {
  confirmWarrantyDocument,
  type ConfirmPayload,
} from "@/app/(warranties)/warranties/actions";
import { addMonths, formatDate, isDate } from "@/lib/warranties/dates";
import type { Confidence, ParsedReceipt } from "@/lib/warranties/parse-receipt";
import { CURRENCIES, DOCUMENT_TYPE_LABELS } from "@/lib/warranties/types";
import { ReminderChoice } from "@/components/warranties/reminder-choice";

type Row = ConfirmPayload["items"][number] & { key: number };

// Shown beside every field, so it is plain which values the parser found,
// which it only guessed, and which nobody has filled in yet.
function Badge({ confidence }: { confidence: Confidence }) {
  if (confidence === "found") {
    return <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">разпознато</span>;
  }
  if (confidence === "guessed") {
    return <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">провери</span>;
  }
  return <span className="ml-2 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-500">въведи</span>;
}

function Label({ text, confidence, children }: { text: string; confidence?: Confidence; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm font-medium">
        {text}
        {confidence && <Badge confidence={confidence} />}
      </span>
      {children}
    </label>
  );
}

const money = (value: string | null) => (value ? value.replace(".", ",") : "");

export function ReviewForm({
  documentId,
  parsed,
  current,
  existingItems,
  defaultReminderDays,
}: {
  defaultReminderDays: readonly number[];
  documentId: string;
  parsed: ParsedReceipt | null;
  // What the document already holds - entered by hand in an earlier visit.
  current: {
    document_type: string;
    merchant: string | null;
    purchase_date: string | null;
    document_number: string | null;
    total_amount: string | null;
    currency: string;
  };
  existingItems: number;
}) {
  const c = parsed?.confidence;
  const [doc, setDoc] = useState({
    document_type: parsed?.documentType ?? current.document_type,
    merchant: current.merchant ?? parsed?.merchant ?? "",
    purchase_date: current.purchase_date ?? parsed?.purchaseDate ?? "",
    document_number: current.document_number ?? parsed?.documentNumber ?? "",
    total_amount: money(current.total_amount ?? parsed?.totalAmount ?? null),
    currency: parsed?.currency ?? current.currency,
  });
  const warranty = parsed?.warrantyMonths != null ? String(parsed.warrantyMonths) : "";
  const [rows, setRows] = useState<Row[]>(() =>
    existingItems > 0
      ? []
      : (parsed?.items.length ? parsed.items : [{ name: "", quantity: 1, price: null }]).map((item, key) => ({
          key,
          product_name: item.name,
          quantity: String(item.quantity),
          price: money(item.price),
          warranty_duration_months: warranty,
          warranty_kind: "commercial",
        })),
  );
  const [reminderDays, setReminderDays] = useState<number[]>([...defaultReminderDays]);
  const [error, setError] = useState<string | null>(null);
  const [itemErrors, setItemErrors] = useState<Record<number, string>>({});
  const [pending, startTransition] = useTransition();

  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((all) => all.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const addRow = () =>
    setRows((all) => [
      ...all,
      {
        key: Math.max(-1, ...all.map((r) => r.key)) + 1,
        product_name: "",
        quantity: "1",
        price: "",
        warranty_duration_months: warranty,
        warranty_kind: "commercial",
      },
    ]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setItemErrors({});
    startTransition(async () => {
      const result = await confirmWarrantyDocument(documentId, {
        ...doc,
        reminder_days: reminderDays,
        items: rows.map((row) => ({
          product_name: row.product_name,
          quantity: row.quantity,
          price: row.price,
          warranty_duration_months: row.warranty_duration_months,
          warranty_kind: row.warranty_kind,
        })),
      });
      // A successful confirmation redirects; only a refusal comes back.
      if (result && !result.ok) {
        setError(result.error);
        setItemErrors(result.itemErrors ?? {});
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5 rounded-xl border border-neutral-200 bg-white p-4">
      <div>
        <h2 className="text-sm font-semibold">Провери и потвърди</h2>
        <p className="mt-1 text-xs text-neutral-500">
          {parsed
            ? "Попълнено от разчетения текст. Поправи каквото е грешно — нищо не се записва, преди да потвърдиш."
            : "Няма разчетен текст. Въведи данните ръчно."}
        </p>
      </div>

      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <Label text="Магазин" confidence={c?.merchant}>
          <input value={doc.merchant} onChange={(e) => setDoc({ ...doc, merchant: e.target.value })} maxLength={200} className={inputClass} />
        </Label>
        <Label text="Дата на покупка" confidence={c?.purchaseDate}>
          <input type="date" value={doc.purchase_date} onChange={(e) => setDoc({ ...doc, purchase_date: e.target.value })} className={inputClass} />
        </Label>
        <Label text="Вид документ" confidence={c?.documentType}>
          <select value={doc.document_type} onChange={(e) => setDoc({ ...doc, document_type: e.target.value })} className={inputClass}>
            {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Label>
        <Label text="Номер" confidence={c?.documentNumber}>
          <input value={doc.document_number} onChange={(e) => setDoc({ ...doc, document_number: e.target.value })} maxLength={100} className={inputClass} />
        </Label>
        <Label text="Обща сума" confidence={c?.totalAmount}>
          <input inputMode="decimal" value={doc.total_amount} onChange={(e) => setDoc({ ...doc, total_amount: e.target.value })} className={inputClass} />
        </Label>
        <Label text="Валута" confidence={c?.currency}>
          <select value={doc.currency} onChange={(e) => setDoc({ ...doc, currency: e.target.value })} className={inputClass}>
            {CURRENCIES.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </Label>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">
          Продукти
          {parsed && <Badge confidence={c!.items} />}
        </legend>

        {parsed?.warrantyMonths != null ? (
          <p className="rounded-md bg-brand-50 px-3 py-2 text-xs text-brand-900">
            Документът посочва гаранция {parsed.warrantyMonths} месеца
            {parsed.warrantyText ? ` („${parsed.warrantyText}“)` : ""}. Провери дали важи за всеки продукт.
          </p>
        ) : (
          <p className="rounded-md bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
            В документа не е открит гаранционен срок. Въведи го от гаранционната карта, или
            остави празно. Законовата гаранция е отделно право и не се попълва сама.
          </p>
        )}

        {existingItems > 0 && rows.length === 0 && (
          <p className="text-xs text-neutral-500">
            Документът вече има {existingItems} {existingItems === 1 ? "продукт" : "продукта"}. Добави още само ако липсват.
          </p>
        )}

        {rows.map((row, index) => {
          const end =
            isDate(doc.purchase_date) && /^\d+$/.test(row.warranty_duration_months) && Number(row.warranty_duration_months) <= 600
              ? addMonths(doc.purchase_date, Number(row.warranty_duration_months))
              : null;
          return (
            <div key={row.key} className={`space-y-3 rounded-lg border p-3 ${itemErrors[index] ? "border-red-300" : "border-neutral-200"}`}>
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-48 flex-1">
                  <Label text="Продукт">
                    <input value={row.product_name} onChange={(e) => setRow(row.key, { product_name: e.target.value })} maxLength={200} className={inputClass} />
                  </Label>
                </div>
                <button
                  type="button"
                  onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}
                  className="min-h-10 px-2 text-sm text-red-600 hover:underline"
                >
                  Премахни
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Label text="Брой">
                  <input inputMode="numeric" value={row.quantity} onChange={(e) => setRow(row.key, { quantity: e.target.value })} className={inputClass} />
                </Label>
                <Label text="Цена">
                  <input inputMode="decimal" value={row.price} onChange={(e) => setRow(row.key, { price: e.target.value })} className={inputClass} />
                </Label>
                <Label text="Гаранция (мес.)">
                  <input inputMode="numeric" value={row.warranty_duration_months} onChange={(e) => setRow(row.key, { warranty_duration_months: e.target.value })} className={inputClass} />
                </Label>
                <Label text="Вид">
                  <select value={row.warranty_kind} onChange={(e) => setRow(row.key, { warranty_kind: e.target.value })} className={inputClass}>
                    <option value="commercial">Търговска</option>
                    <option value="legal">Законова</option>
                  </select>
                </Label>
              </div>
              <p className="text-xs text-neutral-500">
                {end
                  ? `Гаранцията изтича на ${formatDate(end)}.`
                  : row.warranty_duration_months && !isDate(doc.purchase_date)
                    ? "Въведи дата на покупка, за да се изчисли крайната дата."
                    : "Без гаранционен срок."}
              </p>
              {itemErrors[index] && <p className="text-xs text-red-600">{itemErrors[index]}</p>}
            </div>
          );
        })}

        <button type="button" onClick={addRow} className="text-sm font-medium underline">
          + Добави продукт
        </button>
      </fieldset>

      {rows.length > 0 && (
        <ReminderChoice
          legend="Напомняне преди изтичане (за всички продукти тук)"
          value={reminderDays}
          onChange={setReminderDays}
        />
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-neutral-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-700 disabled:opacity-50 sm:w-auto"
      >
        {pending ? "Записване..." : "Потвърди и запиши"}
      </button>
    </form>
  );
}
