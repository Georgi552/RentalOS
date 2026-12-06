import { daysLeft } from "./reminders";

// The reminder a person receives: one mail a day at most, listing every
// product whose reminder fell due, nearest end date first.

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.tedataone.com").replace(/\/$/, "");

export type ReminderLine = {
  itemId: string;
  productName: string;
  merchant: string | null;
  endDate: string; // YYYY-MM-DD
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bgDate(date: string) {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

function whenText(left: number) {
  if (left <= 0) return "изтича днес";
  if (left === 1) return "изтича утре";
  return `изтича след ${left} дни`;
}

export function buildReminderEmail(lines: ReminderLine[], today: string) {
  const sorted = [...lines].sort((a, b) => (a.endDate < b.endDate ? -1 : 1));
  const first = sorted[0];
  const subject =
    sorted.length === 1
      ? `Гаранцията на „${first.productName}“ ${whenText(daysLeft(today, first.endDate))}`
      : `${sorted.length} гаранции изтичат скоро`;

  const rows = sorted
    .map((line) => {
      const left = daysLeft(today, line.endDate);
      const link = `${SITE_URL}/warranties/items/${line.itemId}`;
      return `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e3ebe7">
          <a href="${escapeHtml(link)}" style="color:#0e3a30;font-weight:600;text-decoration:none">${escapeHtml(line.productName)}</a>
          ${line.merchant ? `<div style="color:#7d8f87;font-size:12px">${escapeHtml(line.merchant)}</div>` : ""}
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #e3ebe7;text-align:right;white-space:nowrap">
          ${escapeHtml(bgDate(line.endDate))}<div style="color:#7d8f87;font-size:12px">${escapeHtml(whenText(left))}</div>
        </td>
      </tr>`;
    })
    .join("");

  const html = `<!doctype html><html lang="bg"><body style="margin:0;background:#f4f7f5;font-family:Arial,Helvetica,sans-serif;color:#1d2b26">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#fff;border-radius:12px;padding:24px">
      <p style="margin:0;color:#4a5c55;font-size:13px">Покупки и гаранции</p>
      <h1 style="margin:4px 0 16px;font-size:20px">${escapeHtml(subject)}</h1>
      <p style="margin:0 0 12px;font-size:14px">Ако нещо не работи, сега е моментът да го занесеш в сервиза — с документа за покупка.</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
      <p style="margin:20px 0 0;font-size:12px;color:#7d8f87">
        Напомнянията се избират за всеки продукт. Промени ги от
        <a href="${escapeHtml(`${SITE_URL}/warranties/settings`)}" style="color:#0e3a30">настройките</a> или от страницата на продукта.
      </p>
    </div>
  </div></body></html>`;

  const text = [
    subject,
    "",
    ...sorted.map(
      (line) =>
        `- ${line.productName}${line.merchant ? ` (${line.merchant})` : ""}: ${bgDate(line.endDate)}, ${whenText(daysLeft(today, line.endDate))}\n  ${SITE_URL}/warranties/items/${line.itemId}`,
    ),
    "",
    `Настройки: ${SITE_URL}/warranties/settings`,
  ].join("\n");

  return { subject, html, text };
}
