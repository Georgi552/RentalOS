import { sendEmail } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildReminderEmail, type ReminderLine } from "@/lib/warranties/reminder-email";
import { dueReminder, type ReminderDay } from "@/lib/warranties/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Runs once a day, separately from /api/cron/statements: a failure in the
// warranties module must never cost a tenant their statement.
//
// For every confirmed warranty ending within the next 30 days, works out which
// of the product's chosen reminders is due (lib/warranties/reminders.ts),
// claims it in warranty_reminders, and sends each person one mail listing all
// of theirs. The claim comes first: its unique index is what makes a second
// run on the same day - or a retry by Vercel - send nothing twice.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const horizon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  // A run that died between claiming and sending leaves rows at 'sending'
  // forever, blocking the reminder. Release any older than an hour.
  await admin
    .from("warranty_reminders")
    .update({ status: "failed", error: "Прекъснато изпращане." })
    .eq("status", "sending")
    .lt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());

  const { data: items, error } = await admin
    .from("warranty_items")
    .select("id, user_id, product_name, merchant, warranty_end_date, reminder_days")
    .eq("warranty_confirmed", true)
    .eq("reminder_enabled", true)
    .gte("warranty_end_date", today)
    .lte("warranty_end_date", horizon);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const byUser = new Map<string, { line: ReminderLine; day: ReminderDay }[]>();
  for (const item of items ?? []) {
    const day = dueReminder(item.warranty_end_date, item.reminder_days ?? [], today);
    if (day === null) continue;
    const list = byUser.get(item.user_id) ?? [];
    list.push({
      day,
      line: {
        itemId: item.id,
        productName: item.product_name,
        merchant: item.merchant,
        endDate: item.warranty_end_date,
      },
    });
    byUser.set(item.user_id, list);
  }

  const results: { user: string; status: string; items: number; error?: string }[] = [];

  for (const [userId, due] of byUser) {
    // Claim each reminder. A conflict means it was already sent (or is being
    // sent) for this end date, and it is left out of today's mail.
    const claimed: { id: string; line: ReminderLine }[] = [];
    for (const { day, line } of due) {
      const { data: row, error: claimError } = await admin
        .from("warranty_reminders")
        .insert({
          user_id: userId,
          warranty_item_id: line.itemId,
          days_before: day,
          warranty_end_date: line.endDate,
          reminder_date: today,
          status: "sending",
        })
        .select("id")
        .single();
      if (row) claimed.push({ id: row.id, line });
      else if (claimError && claimError.code !== "23505") {
        results.push({ user: userId, status: "claim-failed", items: 1, error: claimError.message });
      }
    }
    if (claimed.length === 0) continue;

    const ids = claimed.map((c) => c.id);
    const to = await recipient(admin, userId);
    if (!to) {
      await admin
        .from("warranty_reminders")
        .update({ status: "failed", error: "Няма имейл адрес." })
        .in("id", ids);
      results.push({ user: userId, status: "failed", items: ids.length, error: "no address" });
      continue;
    }

    const email = buildReminderEmail(
      claimed.map((c) => c.line),
      today,
    );
    const sent = await sendEmail({ to, ...email, fromName: "TeDataOne" });

    if (sent.ok) {
      await admin
        .from("warranty_reminders")
        .update({
          status: "sent",
          sent_to: to,
          provider_message_id: sent.id,
          sent_at: new Date().toISOString(),
        })
        .in("id", ids);
      results.push({ user: userId, status: "sent", items: ids.length });
    } else {
      await admin
        .from("warranty_reminders")
        .update({ status: "failed", sent_to: to, error: sent.error })
        .in("id", ids);
      results.push({ user: userId, status: "failed", items: ids.length, error: sent.error });
    }
  }

  return Response.json({ today, considered: items?.length ?? 0, results });
}

// The address in the person's settings, or the one they sign in with.
async function recipient(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const { data: settings } = await admin
    .from("warranty_settings")
    .select("reminder_email")
    .eq("user_id", userId)
    .maybeSingle();
  if (settings?.reminder_email) return settings.reminder_email as string;

  const { data } = await admin.auth.admin.getUserById(userId);
  return data.user?.email ?? null;
}
