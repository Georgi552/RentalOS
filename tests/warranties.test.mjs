// Purchases and warranties belong to a person.
//
// The module is for landlords and tenants alike, and a tenant has no
// organization, so isolation here is by user rather than by organization. These
// assert that it holds in both layers - the table policies and the storage
// policies - for two landlords and a tenant of one of them, and that the
// warranty rules from the brief are the database's, not only the form's.

import { freshDatabase, asUser, createLandlord, createTenantUser } from "./helpers/database.mjs";
import { section, ok, fail, equals, rejects, allows } from "./helpers/assert.mjs";

export const name = "purchases and warranties";

export async function run() {
  const db = await freshDatabase();
  const ana = await createLandlord(db, "ana@example.com");
  const boris = await createLandlord(db, "boris@example.com");

  const tenantRow = crypto.randomUUID();
  await db.exec(`insert into public.tenants (id, organization_id, first_name, last_name)
                 values ('${tenantRow}', '${ana.organizationId}', 'Иван', 'Петров')`);
  const ivan = await createTenantUser(db, "ivan@example.com", tenantRow);

  const anaDoc = crypto.randomUUID();
  const borisDoc = crypto.randomUUID();
  const count = async (user, table) =>
    asUser(db, user.id, async () =>
      (await db.query(`select count(*)::int as n from public.${table}`)).rows[0].n,
    );

  section("each person writes their own");
  await asUser(db, ana.id, () =>
    allows(
      db,
      "a landlord files a receipt and two products from it",
      `insert into public.warranty_documents (id, storage_path, file_name, mime_type, file_size)
         values ('${anaDoc}', '${ana.id}/${anaDoc}/bon.jpg', 'bon.jpg', 'image/jpeg', 1000);
       insert into public.warranty_items (document_id, product_name, purchase_date, price) values
         ('${anaDoc}', 'Перална машина', '2026-01-10', '549.00'),
         ('${anaDoc}', 'Сушилня', '2026-01-10', '699.00');`,
    ),
  );
  await asUser(db, boris.id, () =>
    allows(
      db,
      "so does another landlord",
      `insert into public.warranty_documents (id, storage_path, file_name, mime_type, file_size)
         values ('${borisDoc}', '${boris.id}/${borisDoc}/f.pdf', 'f.pdf', 'application/pdf', 1000);
       insert into public.warranty_items (document_id, product_name) values ('${borisDoc}', 'Лаптоп');`,
    ),
  );
  await asUser(db, ivan.id, () =>
    allows(
      db,
      "and a tenant, who has no organization, enters one with no document",
      `insert into public.warranty_items (product_name) values ('Кафемашина');`,
    ),
  );

  section("and sees only their own");
  equals("the first landlord's products", await count(ana, "warranty_items"), 2);
  equals("the other landlord's", await count(boris, "warranty_items"), 1);
  equals("the tenant's, none of their landlord's", await count(ivan, "warranty_items"), 1);
  equals("the tenant sees none of the landlord's documents", await count(ivan, "warranty_documents"), 0);

  section("nobody writes as somebody else");
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "a row claiming another user",
      `insert into public.warranty_items (user_id, product_name) values ('${boris.id}', 'x')`,
      "row-level security",
    ),
  );
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "a product pointed at another person's document",
      `insert into public.warranty_items (document_id, product_name) values ('${borisDoc}', 'x')`,
      "warranty_items_document_fkey",
    ),
  );
  {
    const changed = await asUser(db, ana.id, async () =>
      (await db.query(`update public.warranty_items set notes = 'x' where document_id = '${borisDoc}' returning id`)).rows.length,
    );
    equals("another person's product cannot be changed", changed, 0);
    const removed = await asUser(db, ivan.id, async () =>
      (await db.query(`delete from public.warranty_documents where id = '${anaDoc}' returning id`)).rows.length,
    );
    equals("nor their document deleted, by their tenant either", removed, 0);
  }

  section("a warranty date is a fact only once a person confirms it");
  const insertItem = (columns, values) =>
    `insert into public.warranty_items (product_name, ${columns}) values ('x', ${values})`;
  await asUser(db, ana.id, async () => {
    await rejects(
      db,
      "an assumed date marked confirmed",
      insertItem(
        "warranty_end_date, warranty_source, warranty_confirmed",
        "'2028-01-10', 'assumed', true",
      ),
      "warranty_items_assumed_not_confirmed",
    );
    await rejects(
      db,
      "confirmed with no date at all",
      insertItem("warranty_confirmed", "true"),
      "warranty_items_confirmed_needs_date",
    );
    await rejects(
      db,
      "a date that does not say where it came from",
      insertItem("warranty_end_date", "'2028-01-10'"),
      "warranty_items_end_date_has_source",
    );
    await rejects(
      db,
      "an end before the purchase",
      insertItem(
        "purchase_date, warranty_end_date, warranty_source",
        "'2026-01-10', '2025-12-31', 'user'",
      ),
      "warranty_items_end_after_purchase",
    );
    await allows(
      db,
      "an assumed date, unconfirmed, is allowed as a suggestion",
      insertItem("warranty_end_date, warranty_source", "'2028-01-10', 'assumed'"),
    );
    await allows(
      db,
      "and a date the person entered, confirmed",
      insertItem(
        "warranty_end_date, warranty_source, warranty_confirmed",
        "'2028-01-10', 'user', true",
      ),
    );
  });

  section("deleting a document keeps the products");
  await asUser(db, ana.id, async () => {
    await allows(db, "the receipt is deleted", `delete from public.warranty_documents where id = '${anaDoc}'`);
    const { rows } = await db.query(
      `select count(*)::int as n, count(document_id)::int as linked
         from public.warranty_items where product_name in ('Перална машина', 'Сушилня')`,
    );
    equals("both products are still there", rows[0].n, 2);
    equals("with no document", rows[0].linked, 0);
  });

  section("files are private to their owner");
  await asUser(db, ana.id, () =>
    allows(
      db,
      "an upload under one's own folder",
      `insert into storage.objects (bucket_id, name) values ('warranty-documents', '${ana.id}/d1/bon.jpg')`,
    ),
  );
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "an upload into somebody else's folder",
      `insert into storage.objects (bucket_id, name) values ('warranty-documents', '${boris.id}/d2/x.jpg')`,
      "row-level security",
    ),
  );
  await asUser(db, ana.id, () =>
    rejects(
      db,
      "an upload under the organization's folder, as rental documents use",
      `insert into storage.objects (bucket_id, name) values ('warranty-documents', '${ana.organizationId}/d3/x.jpg')`,
      "row-level security",
    ),
  );
  for (const [who, user] of [["the other landlord", boris], ["the tenant", ivan]]) {
    const seen = await asUser(db, user.id, async () =>
      (await db.query(`select count(*)::int as n from storage.objects where bucket_id = 'warranty-documents'`)).rows[0].n,
    );
    equals(`${who} sees none of the files`, seen, 0);
  }

  section("the bucket is private and limited");
  {
    const { rows } = await db.query(
      `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'warranty-documents'`,
    );
    if (rows.length !== 1) fail("the bucket exists");
    else {
      equals("not public", rows[0].public, false);
      equals("10 MB limit", rows[0].file_size_limit, 10485760);
      if (rows[0].allowed_mime_types.length === 4) ok("PDF and images only");
      else fail("PDF and images only", String(rows[0].allowed_mime_types));
    }
  }
}
