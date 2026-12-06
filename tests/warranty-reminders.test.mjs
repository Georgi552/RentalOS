// Reminders before a warranty runs out.
//
// Two halves: the rule that decides which reminder is due on a given day
// (lib/warranties/reminders.ts, shared by the cron and the pages), and the
// database guarantees around it - what a product may choose, who may read the
// journal, and that the same reminder can never be claimed twice.

import { freshDatabase, asUser, createLandlord, createTenantUser } from "./helpers/database.mjs";
import { section, ok, fail, equals, rejects, allows } from "./helpers/assert.mjs";
import { dueReminder, nextReminderDate, cleanReminderDays } from "../lib/warranties/reminders.ts";

export const name = "warranty reminders";

export async function run() {
  const all = [30, 7, 1];
  const end = "2027-01-31";

  section("which reminder is due");
  equals("31 days before: none yet", dueReminder(end, all, "2026-12-31"), null);
  equals("30 days before: the 30-day one", dueReminder(end, all, "2027-01-01"), 30);
  equals("29 days before, cron missed a day: still the 30-day one", dueReminder(end, all, "2027-01-02"), 30);
  equals("7 days before: the 7-day one", dueReminder(end, all, "2027-01-24"), 7);
  equals("1 day before: the 1-day one", dueReminder(end, all, "2027-01-30"), 1);
  equals("on the end date a missed 1-day one still goes", dueReminder(end, all, "2027-01-31"), 1);
  equals("after the end: nothing", dueReminder(end, all, "2027-02-01"), null);
  equals("entered with 5 days left: the 7-day one, never the 30", dueReminder(end, all, "2027-01-26"), 7);
  equals("only 1 day chosen, 20 left: nothing yet", dueReminder(end, [1], "2027-01-11"), null);
  equals("nothing chosen: nothing", dueReminder(end, [], "2027-01-30"), null);

  section("what the page promises");
  equals("next after the 30-day one went", nextReminderDate(end, all, "2027-01-02", [30]), "2027-01-24");
  equals("due and not sent: today", nextReminderDate(end, all, "2027-01-24", []), "2027-01-24");
  equals("all sent: nothing", nextReminderDate(end, all, "2027-01-31", [1]), null);
  equals("unknown offsets are dropped", cleanReminderDays(["30", 14, "1", 1]).join(","), "30,1");

  section("the database");
  const db = await freshDatabase();
  const ana = await createLandlord(db, "ana@example.com");
  const boris = await createLandlord(db, "boris@example.com");
  const tenantRow = crypto.randomUUID();
  await db.exec(`insert into public.tenants (id, organization_id, first_name, last_name)
                 values ('${tenantRow}', '${ana.organizationId}', 'Иван', 'Петров')`);
  const ivan = await createTenantUser(db, "ivan@example.com", tenantRow);

  const item = crypto.randomUUID();
  await asUser(db, ana.id, () =>
    allows(
      db,
      "a product with the 30 and 1 day reminders",
      `insert into public.warranty_items (id, product_name, purchase_date, warranty_end_date,
         warranty_source, warranty_confirmed, reminder_days, reminder_enabled)
       values ('${item}', 'Пералня', '2025-01-31', '${end}', 'user', true, '{30,1}', true)`,
    ),
  );
  const defaults = await asUser(db, ana.id, async () =>
    (await db.query(`insert into public.warranty_items (product_name) values ('x') returning reminder_days`)).rows[0].reminder_days,
  );
  equals("a product gets all three by default", JSON.stringify(defaults), "[30,7,1]");

  await asUser(db, ana.id, async () => {
    await rejects(
      db,
      "an offset that does not exist",
      `insert into public.warranty_items (product_name, reminder_days) values ('x', '{14}')`,
      "warranty_items_reminder_days_known",
    );
    await rejects(
      db,
      "reminders switched off but offsets still chosen",
      `insert into public.warranty_items (product_name, reminder_days, reminder_enabled) values ('x', '{7}', false)`,
      "warranty_items_reminder_enabled_matches",
    );
    await allows(
      db,
      "no offsets and switched off",
      `insert into public.warranty_items (product_name, reminder_days, reminder_enabled) values ('x', '{}', false)`,
    );
  });

  section("the journal is written by the cron only, and read by its owner");
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "a person cannot write a reminder row",
      `insert into public.warranty_reminders (user_id, warranty_item_id, days_before, warranty_end_date, reminder_date)
       values ('${ana.id}', '${item}', 30, '${end}', '2027-01-01')`,
      "row-level security",
    ),
  );
  // As the service role does it: no role switch.
  await allows(
    db,
    "the cron claims the 30-day reminder",
    `insert into public.warranty_reminders (user_id, warranty_item_id, days_before, warranty_end_date, reminder_date)
     values ('${ana.id}', '${item}', 30, '${end}', '2027-01-01')`,
  );
  await rejects(
    db,
    "a second claim of the same one is refused",
    `insert into public.warranty_reminders (user_id, warranty_item_id, days_before, warranty_end_date, reminder_date)
     values ('${ana.id}', '${item}', 30, '${end}', '2027-01-02')`,
    "warranty_reminders_once",
  );
  await db.exec(`update public.warranty_reminders set status = 'failed' where warranty_item_id = '${item}'`);
  await allows(
    db,
    "after a failure it may be claimed again",
    `insert into public.warranty_reminders (user_id, warranty_item_id, days_before, warranty_end_date, reminder_date)
     values ('${ana.id}', '${item}', 30, '${end}', '2027-01-02')`,
  );
  await allows(
    db,
    "a corrected end date gets its own reminder",
    `insert into public.warranty_reminders (user_id, warranty_item_id, days_before, warranty_end_date, reminder_date)
     values ('${ana.id}', '${item}', 30, '2027-03-31', '2027-03-01')`,
  );
  await rejects(
    db,
    "a reminder filed under another person's product",
    `insert into public.warranty_reminders (user_id, warranty_item_id, days_before, warranty_end_date, reminder_date)
     values ('${boris.id}', '${item}', 7, '${end}', '2027-01-24')`,
    "warranty_reminders_item_fkey",
  );

  const seen = async (user) =>
    asUser(db, user.id, async () => (await db.query(`select count(*)::int as n from public.warranty_reminders`)).rows[0].n);
  equals("the owner sees their reminders", await seen(ana), 3);
  equals("another landlord sees none", await seen(boris), 0);
  equals("the tenant sees none", await seen(ivan), 0);

  await asUser(db, ana.id, () => allows(db, "deleting the product", `delete from public.warranty_items where id = '${item}'`));
  const left = (await db.query(`select count(*)::int as n from public.warranty_reminders where warranty_item_id = '${item}'`)).rows[0].n;
  equals("takes its reminders with it", left, 0);

  section("settings belong to their person");
  await asUser(db, ivan.id, () =>
    allows(db, "a tenant saves their own", `insert into public.warranty_settings (default_reminder_days) values ('{7}')`),
  );
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "nobody writes someone else's",
      `insert into public.warranty_settings (user_id) values ('${boris.id}')`,
      "row-level security",
    ),
  );
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "an address that is not one",
      `insert into public.warranty_settings (reminder_email) values ('not-an-address')`,
      "warranty_settings_reminder_email_check",
    ),
  );
  const theirs = await asUser(db, ana.id, async () =>
    (await db.query(`select count(*)::int as n from public.warranty_settings`)).rows[0].n,
  );
  if (theirs === 0) ok("a landlord cannot read the tenant's settings");
  else fail("a landlord cannot read the tenant's settings", `saw ${theirs}`);
}
