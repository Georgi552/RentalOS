import type { WarrantyItem } from "./types";

// How far ahead "expiring soon" looks. Matches the earliest reminder proposed
// for phase 5.
export const EXPIRING_SOON_DAYS = 30;

// Dates are calendar dates (YYYY-MM-DD) and are compared as such, in UTC, so a
// timezone never moves an expiry by a day.
export function todayIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function toUtc(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDays(date: string, days: number) {
  return new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10);
}

// Calendar months, with the day clamped to the end of a shorter month:
// 31.01 plus one month is 28.02 (29.02 in a leap year), never 03.03.
export function addMonths(date: string, months: number) {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function daysBetween(from: string, to: string) {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export function formatDate(date: string | null) {
  if (!date) return "—";
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

export type WarrantyStatus = "unconfirmed" | "none" | "expired" | "expiring" | "active";

export function warrantyStatus(
  item: Pick<WarrantyItem, "warranty_end_date" | "warranty_confirmed">,
  today: string,
): WarrantyStatus {
  if (!item.warranty_end_date) return "none";
  if (!item.warranty_confirmed) return "unconfirmed";
  const left = daysBetween(today, item.warranty_end_date);
  if (left < 0) return "expired";
  if (left <= EXPIRING_SOON_DAYS) return "expiring";
  return "active";
}

export const WARRANTY_STATUS_LABELS: Record<WarrantyStatus, string> = {
  unconfirmed: "Непотвърдена дата",
  none: "Без гаранция",
  expired: "Изтекла",
  expiring: "Изтича скоро",
  active: "Активна",
};
