"use client";

import { useActionState } from "react";
import { Field, FormError, SelectField, SubmitRow } from "@/components/form";
import type { FormState } from "@/app/(warranties)/warranties/actions";
import { CURRENCIES, DOCUMENT_TYPE_LABELS, type WarrantyDocument } from "@/lib/warranties/types";

export function WarrantyDocumentForm({
  action,
  document,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  document: WarrantyDocument;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const v = (key: keyof WarrantyDocument) =>
    state.values?.[key] ?? (document[key] === null ? "" : String(document[key]));

  return (
    <form action={formAction} className="space-y-4">
      <FormError message={state.error} />
      <SelectField
        label="Вид документ"
        name="document_type"
        defaultValue={v("document_type")}
        options={Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
        error={state.fieldErrors?.document_type}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Магазин" name="merchant" defaultValue={v("merchant")} maxLength={200} />
        <Field label="Дата на покупка" name="purchase_date" type="date" defaultValue={v("purchase_date")} error={state.fieldErrors?.purchase_date} />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Field label="Номер" name="document_number" defaultValue={v("document_number")} maxLength={100} />
        <Field label="Обща сума" name="total_amount" defaultValue={v("total_amount")} error={state.fieldErrors?.total_amount} />
        <SelectField
          label="Валута"
          name="currency"
          defaultValue={v("currency")}
          options={CURRENCIES.map((c) => ({ value: c, label: c }))}
          error={state.fieldErrors?.currency}
        />
      </div>
      <SubmitRow pending={pending} submitLabel="Запиши" cancelHref={`/warranties/documents/${document.id}`} />
    </form>
  );
}
