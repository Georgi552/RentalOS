// Which warranty reminder is due, and when the next one is.
//
// Self-contained - no runtime imports - so the tests load it straight into
// Node, and the cron and the pages both read the same rule.
//
// A product chooses any of three offsets: 30, 7 and 1 day before its end
// date. On a given day the reminder due is the SMALLEST chosen offset that is
// still at least the number of days left. That one rule covers every case:
//
// - on the day itself (30 left -> the 30-day reminder);
// - a day the cron did not run (29 left, 30-day not yet sent -> it goes now);
// - a product entered late (5 left -> the 7-day reminder, never the 30-day);
// - on the end date itself, a 1-day reminder that was missed still goes.
//
// Whether it was already sent is the database's business: warranty_reminders
// has one row per product, offset and end date, and the cron skips any it
// cannot claim.

export const REMINDER_DAYS = [30, 7, 1] as const;
export type ReminderDay = (typeof REMINDER_DAYS)[number];

export const REMINDER_LABELS: Record<ReminderDay, string> = {
  30: "30 дни преди",
  7: "7 дни преди",
  1: "1 ден преди",
};

function toUtc(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function daysLeft(today: string, endDate: string) {
  return Math.round((toUtc(endDate) - toUtc(today)) / 86_400_000);
}

function shift(date: string, days: number) {
  return new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10);
}

// Only the three known offsets, each once, largest first.
export function cleanReminderDays(values: readonly unknown[]): ReminderDay[] {
  return REMINDER_DAYS.filter((day) => values.some((v) => Number(v) === day));
}

export function dueReminder(
  endDate: string,
  chosen: readonly number[],
  today: string,
): ReminderDay | null {
  const left = daysLeft(today, endDate);
  if (left < 0) return null;
  const eligible = cleanReminderDays(chosen).filter((day) => day >= left);
  return eligible.length ? eligible[eligible.length - 1] : null;
}

// The date the next reminder is expected, for showing on a page: today when
// one is due and has not gone yet (`sent` lists the offsets already sent for
// the current end date), otherwise the next offset still ahead.
export function nextReminderDate(
  endDate: string,
  chosen: readonly number[],
  today: string,
  sent: readonly number[] = [],
): string | null {
  const due = dueReminder(endDate, chosen, today);
  if (due !== null && !sent.includes(due)) return today;
  const future = cleanReminderDays(chosen)
    .map((day) => shift(endDate, -day))
    .filter((date) => date > today)
    .sort();
  return future[0] ?? null;
}
