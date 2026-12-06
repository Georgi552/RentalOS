import { REMINDER_DAYS, REMINDER_LABELS } from "@/lib/warranties/reminders";

// The three reminders a product can have. Uncontrolled checkboxes named
// `name`, so a plain form posts every ticked value; pass value + onChange to
// drive it from state instead.
export function ReminderChoice({
  name = "reminder_days",
  defaultValue,
  value,
  onChange,
  legend = "Напомняне преди изтичане",
}: {
  name?: string;
  defaultValue?: readonly number[];
  value?: readonly number[];
  onChange?: (days: number[]) => void;
  legend?: string;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {REMINDER_DAYS.map((day) => {
          const controlled = value !== undefined;
          const checked = controlled ? value.includes(day) : undefined;
          return (
            <label
              key={day}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-neutral-300 px-3 text-sm has-checked:border-brand-500 has-checked:bg-brand-50"
            >
              <input
                type="checkbox"
                name={name}
                value={day}
                {...(controlled
                  ? {
                      checked,
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
                        onChange?.(
                          e.target.checked ? [...value, day] : value.filter((d) => d !== day),
                        ),
                    }
                  : { defaultChecked: defaultValue?.includes(day) ?? true })}
              />
              {REMINDER_LABELS[day]}
            </label>
          );
        })}
      </div>
      <p className="mt-1 text-xs text-neutral-500">
        По имейл. Без отметка — без напомняне. Важи само за потвърдена крайна дата.
      </p>
    </fieldset>
  );
}
