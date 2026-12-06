-- Reminders before a warranty runs out.
--
-- Three offsets exist: 30, 7 and 1 day before the end date. Each product
-- carries its own choice of them, made when it is created; a person's defaults
-- for that choice live in warranty_settings. Only this module's own tables are
-- touched (0030); nothing that existed before it.
--
-- Reminders are not scheduled rows. The daily cron works out from each
-- product's end date and offsets which reminder is due, so editing a date or a
-- choice, or deleting a product, can never leave a stale reminder behind.
-- warranty_reminders is the JOURNAL of what was sent, and its unique index is
-- what stops a person being mailed twice for the same thing.

-- ---------------------------------------------------------------------------
-- Which reminders each product wants
-- ---------------------------------------------------------------------------

alter table public.warranty_items
  add column reminder_days smallint[] not null default '{30,7,1}';

-- Products saved with reminders switched off keep them off.
update public.warranty_items set reminder_days = '{}' where not reminder_enabled;

alter table public.warranty_items
  add constraint warranty_items_reminder_days_known
    check (reminder_days <@ array[30, 7, 1]::smallint[]),
  -- reminder_enabled stays (0030 shipped it) and now means exactly "at least one
  -- offset chosen", so the two can never disagree.
  add constraint warranty_items_reminder_enabled_matches
    check (reminder_enabled = (cardinality(reminder_days) > 0));

-- For the composite key below.
alter table public.warranty_items
  add constraint warranty_items_id_user_key unique (id, user_id);

-- ---------------------------------------------------------------------------
-- A person's defaults
-- ---------------------------------------------------------------------------

create table public.warranty_settings (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  default_reminder_days smallint[] not null default '{30,7,1}'
    check (default_reminder_days <@ array[30, 7, 1]::smallint[]),
  -- Where reminders go. Empty means the address the person signs in with.
  reminder_email text check (reminder_email is null or reminder_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger warranty_settings_set_updated_at
  before update on public.warranty_settings
  for each row execute function public.set_updated_at();

alter table public.warranty_settings enable row level security;

create policy warranty_settings_select_own on public.warranty_settings
  for select to authenticated using (user_id = auth.uid());
create policy warranty_settings_insert_own on public.warranty_settings
  for insert to authenticated with check (user_id = auth.uid());
create policy warranty_settings_update_own on public.warranty_settings
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- What was sent
-- ---------------------------------------------------------------------------

create table public.warranty_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  warranty_item_id uuid not null,
  days_before smallint not null check (days_before in (30, 7, 1)),
  -- The end date the reminder was about. Part of the key: a product whose end
  -- date is corrected gets its reminders again, for the new date.
  warranty_end_date date not null,
  reminder_date date not null,
  -- sending: claimed by a cron run, mail not yet confirmed. sent: the provider
  -- accepted it. failed: it did not, and tomorrow's run may try again.
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  sent_to text,
  provider_message_id text,
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),

  constraint warranty_reminders_item_fkey foreign key (warranty_item_id, user_id)
    references public.warranty_items (id, user_id) on delete cascade
);

-- One reminder per product, offset and end date - claimed before the mail goes
-- out, so two overlapping runs cannot both send it. A failure releases the
-- claim; a later run may retry.
create unique index warranty_reminders_once
  on public.warranty_reminders (warranty_item_id, days_before, warranty_end_date)
  where status in ('sending', 'sent');

create index warranty_reminders_user_idx on public.warranty_reminders (user_id, created_at desc);

alter table public.warranty_reminders enable row level security;

-- Written only by the cron, with the service role. A person may read their own.
create policy warranty_reminders_select_own on public.warranty_reminders
  for select to authenticated using (user_id = auth.uid());

insert into public.schema_migrations (version) values ('0031_warranty_reminders')
on conflict (version) do nothing;
