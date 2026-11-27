"use client";

import { useActionState, useState } from "react";
import { inputClass } from "@/components/form";
import {
  dayBefore,
  defaultSendDay,
  displayDate,
  nextSendDate,
  ordinalDay,
} from "@/lib/statement-schedule";
import { setStatementSendDay, type SendDayState } from "./actions";

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

// One active lease's send day: the organization's rule by default, or a day the
// landlord picks for this tenant. Under it, the next date the statement goes
// out and the day before, when the landlord gets a copy.
export function StatementSchedule({
  leaseId,
  propertyName,
  rentDueDay,
  sendDay,
  leadDays,
  autoSend,
  copyTo,
  tenantHasEmail,
}: {
  leaseId: string;
  propertyName: string;
  rentDueDay: number;
  sendDay: number | null;
  leadDays: number;
  autoSend: boolean;
  copyTo: string | null;
  tenantHasEmail: boolean;
}) {
  const [state, formAction, pending] = useActionState<SendDayState, FormData>(
    setStatementSendDay,
    {},
  );
  const [chosen, setChosen] = useState(sendDay === null ? "" : String(sendDay));
  const saved = sendDay === null ? "" : String(sendDay);

  const fallback = defaultSendDay(rentDueDay, leadDays);
  const effective = chosen === "" ? fallback : Number(chosen);
  const next = nextSendDate(effective);

  return (
    <form action={formAction} className="px-4 py-3">
      <input type="hidden" name="lease_id" value={leaseId} />
      <p className="text-sm font-medium">{propertyName}</p>
      <p className="text-xs text-neutral-500">Падеж: {ordinalDay(rentDueDay)} число</p>

      <div className="mt-2 flex flex-wrap items-end gap-3">
        <label className="block min-w-0 flex-1 basis-60">
          <span className="text-sm text-neutral-600">Изпращай справката на</span>
          <select
            name="statement_send_day"
            value={chosen}
            onChange={(event) => setChosen(event.currentTarget.value)}
            className={inputClass}
          >
            <option value="">
              {ordinalDay(fallback)} число · по подразбиране ({leadDays} дни преди падежа)
            </option>
            {DAYS.map((day) => (
              <option key={day} value={day}>
                {ordinalDay(day)} число
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={pending || chosen === saved}
          className="min-h-10 rounded-md bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-700 disabled:opacity-40"
        >
          {pending ? "Запазвам…" : "Запази"}
        </button>
      </div>

      {state.error && <p className="mt-2 text-xs text-red-600">{state.error}</p>}
      {state.ok && chosen === saved && <p className="mt-2 text-xs text-green-700">Запазено.</p>}

      {!autoSend ? (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Автоматичното изпращане е изключено в Настройки, така че нищо няма да тръгне, докато не
          го включиш.
        </p>
      ) : !tenantHasEmail ? (
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Наемателят няма имейл, така че справката няма да тръгне. Добави го през „Редактирай“.
        </p>
      ) : (
        <p className="mt-2 text-xs text-neutral-500">
          Следващата справка тръгва на {displayDate(next)}.
          {copyTo
            ? ` Ден по-рано, на ${displayDate(dayBefore(next))}, копие идва до теб на ${copyTo}.`
            : ` Ден по-рано, на ${displayDate(dayBefore(next))}, копие идва до теб.`}
          {effective > rentDueDay && " Внимание: денят е след падежа."}
        </p>
      )}
    </form>
  );
}
