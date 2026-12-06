"use client";

import { useActionState } from "react";
import { Field, FormError } from "@/components/form";
import { saveWarrantySettings } from "@/app/(warranties)/warranties/actions";
import { ReminderChoice } from "@/components/warranties/reminder-choice";

export function WarrantySettingsForm({
  defaultReminderDays,
  reminderEmail,
  loginEmail,
}: {
  defaultReminderDays: readonly number[];
  reminderEmail: string | null;
  loginEmail: string | null;
}) {
  const [state, formAction, pending] = useActionState(saveWarrantySettings, {});
  const days = state.values
    ? state.values.reminder_days.split(",").filter(Boolean).map(Number)
    : defaultReminderDays;

  return (
    <form action={formAction} className="mt-6 max-w-lg space-y-6">
      <FormError message={state.error} />
      <ReminderChoice
        key={days.join(",")}
        defaultValue={days}
        legend="Напомняния по подразбиране за нов продукт"
      />
      <Field
        label="Имейл за напомнянията"
        name="reminder_email"
        type="email"
        defaultValue={state.values?.reminder_email ?? reminderEmail ?? ""}
        error={state.fieldErrors?.reminder_email}
        hint={`Празно — на ${loginEmail ?? "адреса, с който влизаш"}.`}
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
      >
        {pending ? "Записване..." : "Запиши"}
      </button>
    </form>
  );
}
