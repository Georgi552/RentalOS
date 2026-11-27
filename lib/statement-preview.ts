import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email";
import { buildStatement, type Statement } from "@/lib/statement";
import { statementHtml, statementSubject, statementText } from "@/lib/statement-email";
import { displayDate } from "@/lib/statement-schedule";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.tedataone.com").replace(/\/$/, "");

// Where the landlord's copy goes: the reply-to address from Settings when there
// is one - it is the mailbox the landlord chose to be written to - and
// otherwise the owner's login address.
async function landlordAddress(admin: SupabaseClient, organizationId: string, replyTo: string | null) {
  if (replyTo?.trim()) return replyTo.trim();

  const { data: members } = await admin
    .from("organization_members")
    .select("user_id, role")
    .eq("organization_id", organizationId);

  const owner = (members ?? []).sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : 0))[0];
  if (!owner) return null;

  const { data } = await admin.auth.admin.getUserById(owner.user_id as string);
  return data.user?.email ?? null;
}

export type PreviewOutcome =
  | { ok: true; to: string }
  | { ok: false; error: string };

// The day before a tenant's statement goes out, the landlord gets the same
// statement with a note on top: when it will be sent and to whom. A wrong bill
// or a missing payment can be fixed that day, because the statement is built
// again at the moment it is sent.
export async function sendStatementPreview(
  admin: SupabaseClient,
  organizationId: string,
  leaseId: string,
  month: string,
  sendDate: string,
): Promise<PreviewOutcome> {
  const { data: organization } = await admin
    .from("organizations")
    .select("name, statement_from_name, statement_reply_to")
    .eq("id", organizationId)
    .maybeSingle();

  const to = await landlordAddress(admin, organizationId, organization?.statement_reply_to ?? null);
  if (!to) return { ok: false, error: "Няма адрес на наемодателя." };

  const when = displayDate(sendDate);
  const link = `${SITE_URL}/statements/${leaseId}/${month}`;
  const row = {
    organization_id: organizationId,
    lease_id: leaseId,
    period_month: `${month}-01`,
    send_date: sendDate,
    sent_to: to,
  };

  const statement = await buildStatement(admin, organizationId, leaseId, month);

  // A statement sent on the 1st has its copy on the last day of the month
  // before, when the ledger does not reach the new month yet unless something
  // is already charged in it. The landlord still hears that it goes out
  // tomorrow and to whom; the figures can be read tomorrow.
  const result = statement
    ? await sendEmail({
        to,
        subject: `Утре до ${statement.tenantName}: ${statementSubject(statement)}`,
        ...withNotice(statement, when, link),
        fromName: organization?.statement_from_name ?? statement.organizationName,
      })
    : await sendNoticeOnly(admin, leaseId, month, when, link, to, organization);

  if (!result.ok) {
    await admin.from("statement_previews").insert({ ...row, status: "failed", error: result.error });
    return { ok: false, error: result.error };
  }

  await admin
    .from("statement_previews")
    .insert({ ...row, status: "sent", provider_message_id: result.id });
  return { ok: true, to };
}

function withNotice(statement: Statement, when: string, link: string) {
  const lines = statement.tenantEmail
    ? [
        `Утре, ${when}, тази справка ще бъде изпратена автоматично на ${statement.tenantName} (${statement.tenantEmail}).`,
        "Ако нещо трябва да се поправи - сметка, плащане - направи го днес. Справката се сглобява наново в момента на изпращане.",
      ]
    : [
        `Утре, ${when}, е денят за справката на ${statement.tenantName}, но наемателят няма имейл и тя няма да тръгне.`,
        "Добави имейл в профила му, ако искаш да я получи.",
      ];
  return {
    html: statementHtml(statement, { lines, link }),
    text: [...lines, link, "", statementText(statement)].join("\n"),
  };
}

async function sendNoticeOnly(
  admin: SupabaseClient,
  leaseId: string,
  month: string,
  when: string,
  link: string,
  to: string,
  organization: { name?: string | null; statement_from_name?: string | null } | null,
) {
  const { data: lease } = await admin
    .from("leases")
    .select("property:properties(name), tenant:tenants(first_name, last_name, email)")
    .eq("id", leaseId)
    .maybeSingle();

  const info = lease as unknown as {
    property: { name: string } | null;
    tenant: { first_name: string; last_name: string; email: string | null } | null;
  } | null;
  const tenant = info?.tenant ? `${info.tenant.first_name} ${info.tenant.last_name}` : "наемателя";
  const property = info?.property?.name ?? "имота";

  const lines = info?.tenant?.email
    ? [
        `Утре, ${when}, справката за ${month} за ${property} ще бъде изпратена автоматично на ${tenant} (${info.tenant.email}).`,
        "Месецът започва утре, затова числата още не могат да се покажат. Ще ги видиш на линка утре, преди да тръгне справката - тя се сглобява в момента на изпращане.",
      ]
    : [
        `Утре, ${when}, е денят за справката на ${tenant} за ${property}, но наемателят няма имейл и тя няма да тръгне.`,
        "Добави имейл в профила му, ако искаш да я получи.",
      ];

  return sendEmail({
    to,
    subject: `Утре до ${tenant}: справка за ${month} · ${property}`,
    html: `<!doctype html><html lang="bg"><body style="font-family:system-ui,sans-serif;color:#10241e;font-size:14px">
      ${lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
      <p><a href="${escapeHtml(link)}">Отвори справката</a></p></body></html>`,
    text: [...lines, link].join("\n"),
    fromName: organization?.statement_from_name ?? organization?.name ?? null,
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
