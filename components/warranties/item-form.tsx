"use client";

import { useActionState, useState } from "react";
import { Field, FormError, SelectField, SubmitRow, TextAreaField, inputClass } from "@/components/form";
import type { FormState } from "@/app/(warranties)/warranties/actions";
import { ReminderChoice } from "@/components/warranties/reminder-choice";
import { addMonths, isDate } from "@/lib/warranties/dates";
import { CURRENCIES, WARRANTY_KIND_LABELS, type WarrantyItem } from "@/lib/warranties/types";

export function WarrantyItemForm({
  action,
  item,
  defaults,
  defaultReminderDays,
  submitLabel,
  cancelHref,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  item?: WarrantyItem;
  // Taken from the document when a product is added to one.
  defaults?: { merchant?: string | null; purchase_date?: string | null; currency?: string };
  // From the person's settings, for a new product.
  defaultReminderDays: readonly number[];
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = (key: string, fallback = "") => {
    if (state.values?.[key] !== undefined) return state.values[key];
    const fromItem = item?.[key as keyof WarrantyItem];
    if (fromItem !== undefined && fromItem !== null) return String(fromItem);
    const fromDefaults = defaults?.[key as keyof typeof defaults];
    return fromDefaults ?? fallback;
  };

  // The three warranty fields react to each other: typing the months fills in
  // the end date, so the date the person saves is one they have seen.
  const [purchase, setPurchase] = useState(v("purchase_date"));
  const [months, setMonths] = useState(v("warranty_duration_months"));
  const [endDate, setEndDate] = useState(v("warranty_end_date"));

  function recompute(nextPurchase: string, nextMonths: string) {
    if (isDate(nextPurchase) && /^\d+$/.test(nextMonths) && Number(nextMonths) <= 600) {
      setEndDate(addMonths(nextPurchase, Number(nextMonths)));
    }
  }

  const assumed = !state.values && item?.warranty_source === "assumed";
  const reminderDays = state.values
    ? state.values.reminder_days.split(",").filter(Boolean).map(Number)
    : (item?.reminder_days ?? defaultReminderDays);

  return (
    <form action={formAction} className="mt-6 max-w-xl space-y-4">
      <FormError message={state.error} />

      <Field label="Продукт" name="product_name" required defaultValue={v("product_name")} error={state.fieldErrors?.product_name} maxLength={200} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Магазин" name="merchant" defaultValue={v("merchant")} maxLength={200} />
        <Field label="Категория" name="category" defaultValue={v("category")} hint="Напр. Електроуреди" maxLength={100} />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Field label="Брой" name="quantity" type="number" min="1" defaultValue={v("quantity", "1")} error={state.fieldErrors?.quantity} />
        <Field label="Цена" name="price" defaultValue={v("price")} error={state.fieldErrors?.price} />
        <SelectField
          label="Валута"
          name="currency"
          defaultValue={v("currency", "EUR")}
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          error={state.fieldErrors?.currency}
        />
      </div>

      <fieldset className="space-y-4 rounded-xl border border-neutral-200 p-4">
        <legend className="px-1 text-sm font-semibold">Гаранция</legend>

        {assumed && (
          <p className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
            Крайната дата е предположение. Провери я — щом запишеш, тя става твоя и
            напомнянията се включват.
          </p>
        )}

        <label className="block">
          <span className="text-sm font-medium">Дата на покупка</span>
          <input
            type="date"
            name="purchase_date"
            value={purchase}
            onChange={(e) => {
              setPurchase(e.currentTarget.value);
              recompute(e.currentTarget.value, months);
            }}
            className={inputClass}
          />
          {state.fieldErrors?.purchase_date && (
            <span className="mt-1 block text-xs text-red-600">{state.fieldErrors.purchase_date}</span>
          )}
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Срок (месеци)</span>
            <input
              type="number"
              name="warranty_duration_months"
              min={0}
              max={600}
              value={months}
              onChange={(e) => {
                setMonths(e.currentTarget.value);
                recompute(purchase, e.currentTarget.value);
              }}
              className={inputClass}
            />
            <span className="mt-1 block text-xs text-neutral-500">
              {state.fieldErrors?.warranty_duration_months ?? "Попълва крайната дата."}
            </span>
          </label>
          <label className="block">
            <span className="text-sm font-medium">Крайна дата</span>
            <input
              type="date"
              name="warranty_end_date"
              value={endDate}
              onChange={(e) => setEndDate(e.currentTarget.value)}
              className={inputClass}
            />
            {state.fieldErrors?.warranty_end_date && (
              <span className="mt-1 block text-xs text-red-600">{state.fieldErrors.warranty_end_date}</span>
            )}
          </label>
        </div>

        <SelectField
          label="Вид гаранция"
          name="warranty_kind"
          defaultValue={v("warranty_kind", "commercial")}
          options={Object.entries(WARRANTY_KIND_LABELS).map(([value, label]) => ({ value, label }))}
          error={state.fieldErrors?.warranty_kind}
        />

        {/* Keyed by the saved choice so a refused submit re-ticks what was sent. */}
        <ReminderChoice key={reminderDays.join(",")} defaultValue={reminderDays} />
      </fieldset>

      <TextAreaField label="Бележки" name="notes" defaultValue={v("notes")} />

      <SubmitRow pending={pending} submitLabel={submitLabel} cancelHref={cancelHref} />
    </form>
  );
}
