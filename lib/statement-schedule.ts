// When a lease's statement goes out. The cron and the tenant's page both read
// this, so the day the page promises is the day the cron mails.

export type ScheduledLease = {
  rent_due_day: number;
  // Chosen per lease in the tenant's profile. Null keeps the organization rule.
  statement_send_day: number | null;
};

// The organization's rule: lead_days before the rent is due, never before the
// 1st, because a statement is for the month it is sent in.
export function defaultSendDay(rentDueDay: number, leadDays: number) {
  return Math.max(1, rentDueDay - leadDays);
}

export function sendDay(lease: ScheduledLease, leadDays: number) {
  return lease.statement_send_day ?? defaultSendDay(lease.rent_due_day, leadDays);
}

// "1-во", "2-ро", "7-мо", "11-то", "21-во" - the Bulgarian ordinal suffix.
export function ordinalDay(day: number) {
  const last = day % 10;
  const teen = day % 100 >= 11 && day % 100 <= 19;
  if (!teen && last === 1) return `${day}-во`;
  if (!teen && last === 2) return `${day}-ро`;
  if (!teen && (last === 7 || last === 8)) return `${day}-мо`;
  return `${day}-то`;
}

function iso(year: number, monthIndex: number, day: number) {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

// The next date this day falls on, counted in UTC like the cron. Today counts
// as gone: the cron runs in the morning, so by the time anyone reads the page
// today's send has happened.
export function nextSendDate(day: number, now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return day > now.getUTCDate() ? iso(year, month, day) : iso(year, month + 1, day);
}

// The day before a date, for the landlord's copy.
export function dayBefore(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// "2026-12-17" as "17.12.2026".
export function displayDate(date: string) {
  const [year, month, day] = date.split("-");
  return `${day}.${month}.${year}`;
}
