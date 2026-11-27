import { createAdminClient } from "@/lib/supabase/admin";
import { sendStatementFor } from "@/app/(dashboard)/statements/actions";
import { sendStatementPreview } from "@/lib/statement-preview";
import { sendDay, type ScheduledLease } from "@/lib/statement-schedule";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Runs once a day. A statement goes out on the lease's statement_send_day, or
// statement_lead_days before its rent_due_day when none was chosen, and the
// landlord gets a copy the day before (lib/statement-schedule.ts).
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");

  // Without a secret this endpoint would let anyone on the internet mail every
  // tenant, so it refuses to run rather than defaulting to open.
  if (!secret) {
    return Response.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  }
  if (authorization !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();

  // Recurring bills first, so this month's fixed charges exist before any
  // statement for this month is built. A failure here is reported but does not
  // stop the statements: a send day missed is a month without a statement.
  const { data: recurringWritten, error: recurringError } = await admin.rpc(
    "generate_recurring_bills",
  );

  const today = new Date();
  const dayOfMonth = today.getUTCDate();
  const month = today.toISOString().slice(0, 7);
  const period = `${month}-01`;
  // Tomorrow decides the landlord's copy. On the last day of a month that is
  // next month's 1st, and the copy is of next month's statement.
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const tomorrowDay = tomorrow.getUTCDate();
  const tomorrowMonth = tomorrow.toISOString().slice(0, 7);
  const tomorrowDate = tomorrow.toISOString().slice(0, 10);

  const { data: leases, error } = await admin
    .from("leases")
    .select(
      "id, organization_id, rent_due_day, statement_send_day, organization:organizations!inner(statement_auto_send, statement_lead_days)",
    )
    .eq("status", "active")
    .eq("organization.statement_auto_send", true);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  const scheduled = (
    (leases ?? []) as unknown as (ScheduledLease & {
      id: string;
      organization_id: string;
      organization: { statement_lead_days: number } | null;
    })[]
  ).map((lease) => ({
    ...lease,
    day: sendDay(lease, lease.organization?.statement_lead_days ?? 3),
  }));

  const due = scheduled.filter((lease) => lease.day === dayOfMonth);
  const previewDue = scheduled.filter((lease) => lease.day === tomorrowDay);

  const results: { lease: string; status: string; error?: string }[] = [];

  for (const lease of due) {
    // Never mail the same tenant twice for one month, whatever restarts.
    const { data: already } = await admin
      .from("statement_sends")
      .select("id")
      .eq("lease_id", lease.id)
      .eq("period_month", period)
      .eq("status", "sent")
      .maybeSingle();

    if (already) {
      results.push({ lease: lease.id, status: "skipped" });
      continue;
    }

    const outcome = await sendStatementFor(
      admin,
      lease.organization_id,
      lease.id,
      month,
      "scheduled",
    );

    results.push(
      outcome.ok
        ? { lease: lease.id, status: "sent" }
        : { lease: lease.id, status: "failed", error: outcome.error },
    );
  }

  // The landlord's copy, a day ahead of the tenant's statement. After the
  // statements, so a slow copy does not hold up the ones due today.
  const previews: { lease: string; status: string; error?: string }[] = [];
  const previewPeriod = `${tomorrowMonth}-01`;

  for (const lease of previewDue) {
    // A statement already sent by hand this month will not go out tomorrow, so
    // there is nothing to warn about; and one copy per month is enough.
    const [{ data: sent }, { data: previewed }] = await Promise.all([
      admin
        .from("statement_sends")
        .select("id")
        .eq("lease_id", lease.id)
        .eq("period_month", previewPeriod)
        .eq("status", "sent")
        .maybeSingle(),
      admin
        .from("statement_previews")
        .select("id")
        .eq("lease_id", lease.id)
        .eq("period_month", previewPeriod)
        .eq("status", "sent")
        .maybeSingle(),
    ]);

    if (sent || previewed) {
      previews.push({ lease: lease.id, status: "skipped" });
      continue;
    }

    const outcome = await sendStatementPreview(
      admin,
      lease.organization_id,
      lease.id,
      tomorrowMonth,
      tomorrowDate,
    );

    previews.push(
      outcome.ok
        ? { lease: lease.id, status: "sent" }
        : { lease: lease.id, status: "failed", error: outcome.error },
    );
  }

  return Response.json({
    month,
    dayOfMonth,
    recurringBills: recurringError ? { error: recurringError.message } : recurringWritten,
    considered: due.length,
    results,
    previews,
  });
}
