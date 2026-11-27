-- The day a tenant's statement goes out, chosen per lease, and a copy to the
-- landlord the day before.
--
-- Until now every lease was mailed statement_lead_days before its own
-- rent_due_day, one rule for the whole organization. The landlord wants to pick
-- the day per tenant. statement_send_day holds that choice; null keeps the old
-- rule, so nothing changes for a lease nobody has touched.
--
-- 1 to 28, like rent_due_day: every month has those days, so a statement can
-- never be scheduled for a day that does not exist.

alter table public.leases
  add column statement_send_day smallint
    check (statement_send_day between 1 and 28);

comment on column public.leases.statement_send_day is
  'Day of the month the statement is mailed. Null: statement_lead_days before rent_due_day.';

-- The landlord's copy. Its own table rather than a third trigger on
-- statement_sends: that table records what a TENANT was told, and its
-- one-success-per-month index is what stops the cron mailing a tenant twice.
-- A preview mixed into it would either be refused by that index or, worse,
-- count as the tenant's statement and stop the real one going out.
create table public.statement_previews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  lease_id uuid not null,
  period_month date not null,
  -- The day the tenant's statement is due to go out, as the preview announced.
  send_date date not null,
  sent_to text not null,
  sent_at timestamptz not null default now(),
  status text not null check (status in ('sent', 'failed')),
  provider_message_id text,
  error text,

  constraint statement_previews_period_is_month
    check (date_trunc('month', period_month) = period_month),
  constraint statement_previews_lease_fkey foreign key (lease_id, organization_id)
    references public.leases (id, organization_id) on delete cascade
);

create index statement_previews_organization_id_idx
  on public.statement_previews (organization_id);

-- One successful preview per lease per month, so a cron that runs twice does
-- not mail the landlord twice.
create unique index statement_previews_one_success_per_month
  on public.statement_previews (lease_id, period_month)
  where status = 'sent';

alter table public.statement_previews enable row level security;

-- Written only by the cron, with the service role. A landlord may read their
-- own; a tenant has no policy and sees nothing.
create policy statement_previews_select_member on public.statement_previews
  for select to authenticated using (public.is_org_member(organization_id));

insert into public.schema_migrations (version) values ('0029_statement_schedule')
on conflict (version) do nothing;
