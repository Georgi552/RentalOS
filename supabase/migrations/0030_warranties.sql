-- Purchases and warranties: a module of its own, beside the rental one.
--
-- Nothing here touches an existing table, policy or bucket. The new tables
-- refer to auth.users and to each other, and nothing that existed before refers
-- to them, so dropping this module would leave RentalOS exactly as it was.
--
-- Owned by a PERSON, not an organization. A tenant account has no organization
-- by design (0024), and this module is for tenants and landlords alike, so the
-- tenancy key everywhere else in the schema cannot be the one here. A tenant
-- whose portal access is revoked keeps their own purchases, which is right:
-- they were never the landlord's.
--
-- The same two layers as the rest of the schema: RLS on every row, and a
-- composite foreign key on (id, user_id) so an item can never point at somebody
-- else's document even with a hand-crafted insert.
--
-- Reminders and their settings come with phase 5, together with the code that
-- writes them.

-- ---------------------------------------------------------------------------
-- warranty_documents: one uploaded receipt, invoice or warranty card
-- ---------------------------------------------------------------------------

create table public.warranty_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,

  -- <user_id>/<document id>/<file name> in the warranty-documents bucket. The
  -- storage policies check the first segment.
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  file_size bigint not null check (file_size > 0 and file_size <= 10485760),

  document_type text not null default 'receipt'
    check (document_type in ('receipt', 'invoice', 'warranty_card', 'other')),
  merchant text,
  purchase_date date,
  document_number text,
  total_amount numeric(12, 2) check (total_amount is null or total_amount >= 0),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),

  -- What OCR read, kept so the parser can be improved against real documents
  -- later without asking anyone to upload them again.
  extracted_text text,
  -- pending: uploaded, not read. extracted: read, not yet confirmed by a person.
  -- confirmed: a person checked the figures. failed: reading gave nothing usable.
  extraction_status text not null default 'pending'
    check (extraction_status in ('pending', 'extracted', 'confirmed', 'failed')),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint warranty_documents_id_user_key unique (id, user_id)
);

create index warranty_documents_user_id_idx
  on public.warranty_documents (user_id, created_at desc);

create trigger warranty_documents_set_updated_at
  before update on public.warranty_documents
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- warranty_items: one product. A document may hold several, and a product may
-- be entered with no document at all.
-- ---------------------------------------------------------------------------

create table public.warranty_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  document_id uuid,

  product_name text not null check (length(btrim(product_name)) > 0),
  category text,
  -- Copied from the document when there is one, so a product entered by hand
  -- with no receipt still says where it was bought.
  merchant text,
  quantity integer not null default 1 check (quantity > 0),
  price numeric(12, 2) check (price is null or price >= 0),
  currency text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  purchase_date date,

  warranty_duration_months integer
    check (warranty_duration_months is null or warranty_duration_months between 0 and 600),
  warranty_end_date date,

  -- Where the end date came from. 'document' and 'user' are facts; 'assumed' is
  -- a suggestion - a purchase date was found and nothing more - and is never
  -- treated as one.
  warranty_source text check (warranty_source in ('document', 'user', 'assumed')),
  -- The seller's or maker's promise, or the statutory guarantee of conformity.
  -- Different rights with different terms, never shown as one.
  warranty_kind text not null default 'commercial'
    check (warranty_kind in ('commercial', 'legal')),
  -- A person has looked at the end date and accepted it. Reminders are sent only
  -- for these.
  warranty_confirmed boolean not null default false,

  reminder_enabled boolean not null default true,
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- SET NULL (document_id) only: a plain SET NULL on a composite key would null
  -- user_id too and fail the delete (DECISIONS.md).
  constraint warranty_items_document_fkey foreign key (document_id, user_id)
    references public.warranty_documents (id, user_id) on delete set null (document_id),

  -- An end date always says where it came from.
  constraint warranty_items_end_date_has_source
    check (warranty_end_date is null or warranty_source is not null),
  -- Nothing can be confirmed that is not there.
  constraint warranty_items_confirmed_needs_date
    check (not warranty_confirmed or warranty_end_date is not null),
  -- Confirming an assumed date makes it the person's own: the app writes
  -- source = 'user' at the same time. An assumed date that claims to be
  -- confirmed is the exact mix-up the brief forbids.
  constraint warranty_items_assumed_not_confirmed
    check (not (warranty_source = 'assumed' and warranty_confirmed)),
  constraint warranty_items_end_after_purchase
    check (warranty_end_date is null or purchase_date is null or warranty_end_date >= purchase_date)
);

create index warranty_items_user_id_idx on public.warranty_items (user_id, warranty_end_date);
create index warranty_items_document_id_idx on public.warranty_items (document_id);

create trigger warranty_items_set_updated_at
  before update on public.warranty_items
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security: a person sees and changes only their own rows
-- ---------------------------------------------------------------------------

alter table public.warranty_documents enable row level security;
alter table public.warranty_items enable row level security;

create policy warranty_documents_select_own on public.warranty_documents
  for select to authenticated using (user_id = auth.uid());
create policy warranty_documents_insert_own on public.warranty_documents
  for insert to authenticated with check (user_id = auth.uid());
create policy warranty_documents_update_own on public.warranty_documents
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy warranty_documents_delete_own on public.warranty_documents
  for delete to authenticated using (user_id = auth.uid());

create policy warranty_items_select_own on public.warranty_items
  for select to authenticated using (user_id = auth.uid());
create policy warranty_items_insert_own on public.warranty_items
  for insert to authenticated with check (user_id = auth.uid());
create policy warranty_items_update_own on public.warranty_items
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy warranty_items_delete_own on public.warranty_items
  for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage: a private bucket of its own
--
-- Not the existing 'documents' bucket. Migration 0024 lets tenants read objects
-- there by property, and this module's files must never fall under a rule
-- written for rental documents.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'warranty-documents',
  'warranty-documents',
  false,
  10485760, -- 10 MB
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

create policy warranty_storage_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'warranty-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy warranty_storage_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'warranty-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy warranty_storage_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'warranty-documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'warranty-documents' and (storage.foldername(name))[1] = auth.uid()::text);

create policy warranty_storage_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'warranty-documents' and (storage.foldername(name))[1] = auth.uid()::text);

insert into public.schema_migrations (version) values ('0030_warranties')
on conflict (version) do nothing;
