// The day a statement goes out, chosen per lease, and the landlord's copy the
// day before (migration 0029).

import {
  freshDatabase,
  asUser,
  createLandlord,
  createTenantUser,
} from "./helpers/database.mjs";
import { section, equals, rejects } from "./helpers/assert.mjs";

export const name = "statement schedule";

export async function run() {
  const db = await freshDatabase();
  const owner = await createLandlord(db, "owner@example.com");
  const other = await createLandlord(db, "other@example.com");
  const org = owner.organizationId;

  const property = crypto.randomUUID();
  const tenant = crypto.randomUUID();
  const lease = crypto.randomUUID();
  await db.exec(`
    insert into public.properties (id, organization_id, name, address)
      values ('${property}', '${org}', 'Бели брези', 'а');
    insert into public.tenants (id, organization_id, first_name, last_name)
      values ('${tenant}', '${org}', 'К', 'С');
    insert into public.leases
      (id, organization_id, property_id, tenant_id, start_date, monthly_rent,
       currency, rent_due_day)
      values ('${lease}', '${org}', '${property}', '${tenant}', '2026-05-21', 550,
              'EUR', 20);`);

  section("the send day");
  equals(
    "a lease nobody has touched keeps the organization's rule",
    (await db.query(`select statement_send_day from public.leases where id = '${lease}'`)).rows[0]
      .statement_send_day,
    null,
  );
  await asUser(db, owner.id, async () => {
    equals(
      "the landlord can choose a day",
      (await db.query(`update public.leases set statement_send_day = 17
                       where id = '${lease}' returning statement_send_day`)).rows[0]?.statement_send_day,
      17,
    );
  });
  await rejects(
    db,
    "a day some months do not have is refused",
    `update public.leases set statement_send_day = 31 where id = '${lease}'`,
    "leases_statement_send_day_check",
  );
  await rejects(
    db,
    "and so is day zero",
    `update public.leases set statement_send_day = 0 where id = '${lease}'`,
    "leases_statement_send_day_check",
  );
  await asUser(db, other.id, async () => {
    equals(
      "another landlord cannot change it",
      (await db.query(`update public.leases set statement_send_day = 3
                       where id = '${lease}' returning id`)).rows.length,
      0,
    );
  });

  section("the landlord's copy");
  const preview = (status, month = "2026-12-01") =>
    `insert into public.statement_previews
       (organization_id, lease_id, period_month, send_date, sent_to, status)
       values ('${org}', '${lease}', '${month}', '2026-12-17', 'owner@example.com', '${status}')`;

  await db.exec(preview("sent"));
  await rejects(
    db,
    "one successful copy per lease and month",
    preview("sent"),
    "statement_previews_one_success_per_month",
  );
  await db.exec(preview("failed"));
  equals(
    "a failure beside it is kept, so the reason can be read",
    (await db.query("select count(*)::int as n from public.statement_previews")).rows[0].n,
    2,
  );
  await rejects(
    db,
    "the month is a month, not a day",
    preview("sent", "2027-01-05"),
    "statement_previews_period_is_month",
  );

  section("who sees the copies");
  await asUser(db, owner.id, async () => {
    equals(
      "the landlord reads their own",
      (await db.query("select count(*)::int as n from public.statement_previews")).rows[0].n,
      2,
    );
    await rejects(
      db,
      "but does not write them: only the cron does",
      preview("sent", "2027-01-01"),
      "row-level security",
    );
  });
  await asUser(db, other.id, async () => {
    equals(
      "another landlord sees none",
      (await db.query("select count(*)::int as n from public.statement_previews")).rows[0].n,
      0,
    );
  });
  const tenantUser = await createTenantUser(db, "tenant@example.com", tenant);
  await asUser(db, tenantUser.id, async () => {
    equals(
      "nor does the tenant",
      (await db.query("select count(*)::int as n from public.statement_previews")).rows[0].n,
      0,
    );
  });
}
