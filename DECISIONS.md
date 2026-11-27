# Decisions

Rules that were arrived at the hard way. Each one is here because the obvious
version of it charged somebody the wrong amount, and each was corrected by the
landlord looking at real invoices and saying "that is not how it works".

Read this before touching anything that produces a number. The reasoning
matters more than the rule: a future change that contradicts one of these is
probably reintroducing a bug that has already been paid for once.

`git log` carries the same reasoning per change, in more detail.

---

## Money never touches a JavaScript number

Amounts are PostgreSQL `numeric` and **must** be read with a `::text` cast:

```ts
.select("monthly_rent::text")
```

Without the cast PostgREST returns a JSON number and supabase-js parses it into
a double, where `0.07 * 3 === 0.21000000000000002`. Amounts therefore travel
through the app as exact decimal strings.

- Addition goes through `addMoney()` in `lib/money.ts`, which works in integer
  cents via BigInt.
- Comparison goes through `compareMoney()`.
- Sums are computed in PostgreSQL, in the views, never in TypeScript.
- The only permitted `Number()` on an amount is pixel geometry in a chart.

## A bill is charged by the END of its billing period

Not by its issue date, and not by the period's start or midpoint.

The charge month is the first rent cycle whose due day falls after the period
ended — `public.charge_month(date, rent_due_day)`.

Measured against real invoices on a lease with rent due on the 20th:

| Period | Charged |
|---|---|
| 14.06 – 30.06 | July |
| 15.07 – 13.08 | August |

Those invoices were issued on 21.07 and 20.08. Charging by issue date put both
a month late. A provider that invoices late must not shift the tenant's month.

There is one floor under this: **a bill is never charged in a month before the
invoice existed.** If the issue date falls in a later calendar month than the
one the period end picked, the charge moves forward to the month of issue —
`public.bill_charge_month(date, date, integer)`.

The invoice that forced it, from Електрохолд, on a lease with rent due on the
15th:

| Period | Issued | Period end says | Charged |
|---|---|---|---|
| 12.07 – 11.08 | 10.09 | August | September |

August's statement went out on 15.08, three weeks before that invoice existed.
This account is read around the 11th and invoiced around the 10th of the
following month, so the period end alone put *every* invoice on it into a closed
month. The override was meant for the odd late invoice, not for one account
every month.

The floor is the **calendar month** of issue, deliberately not the rent cycle
containing the issue date. Електрохолд issues around the 20th, which on the
other lease is exactly the rent due day: keying off the cycle would put an
invoice issued on the 21st a month later than one issued on the 20th, so one
day of provider slippage would move a whole month. The two invoices in the table
above would both have landed in August, leaving July with no electricity at all.
The calendar month turns over on the 1st, far from any due day, so it only
reacts to a provider being late by a full month.

Measured across every bill on the live database, the floor moves exactly one of
17, and leaves the two invoices this rule was built on where they were.

Consequence: an invoice that arrives very late can still land in a month whose
statement has already been sent, when the lateness is under a month.
`bills.charge_month_override` moves it by hand.

## Periods may not overlap, but a month may hold several

A provider sometimes splits one cycle into two invoices, and sometimes issues a
5–15 day fragment. Each is charged in its own nearest cycle, so a month can
legitimately carry 35 days of consumption.

What must never happen is two bills covering the same days, which would bill
the consumption twice. A trigger
(`public.bills_reject_overlapping_period`) refuses partial overlap, an
identical period, one contained in another, and one spanning another. Adjacent
periods pass.

An earlier version grouped contiguous short periods into the first one's month.
That was dropped: it decided for the landlord, and the period-end rule already
puts fragments where they belong.

## A month is not a debt before its due day

The ledger shows an upcoming month — seeing what is coming is useful — but its
charges only enter the balance once `due_date <= current_date`.

A payment counts the moment it lands, so a prepayment shows as credit
immediately. Columns: `due_date`, `is_due`, `charges_due`.

Without this, on the 4th of a month with rent due on the 20th, the tenant
appeared to owe rent nobody had asked them for yet.

## The invoice total and the amount payable are different numbers

Every provider prints both, each in its own way:

| Provider | Charge for the period | Payable now |
|---|---|---|
| Топлофикация | `ВСИЧКО по фактура` | `Оставаща сума за плащане` |
| Софийска вода | `Сума по фактура` | `ОБЩА ДЪЛЖИМА СУМА` (adds `Старо салдо`) |
| Електрохолд | `Обща стойност на сделката` | a boxed `NN,NN €` on a line of its own |

Електрохолд prints no *label* for the payable figure, only a box. It was read as
absent until an invoice applied a −2.94 compensation and the tenant was charged
43.01 where 40.07 was payable. Two such boxes exist per invoice; the first is
this invoice and the second the past period.

A real invoice charged 41.34 for the month while nothing was payable, because a
75.84 equalisation credit covered it.

Which figure belongs on a tenant's statement is **not** a parsing question: a
credit from an equalisation account belongs to whoever paid the instalments
that produced it. So when the two differ, the bill is never written
automatically. The reading goes to the form with both numbers shown and the
landlord decides. `bills.invoice_total` keeps the other figure visible.

## A tenant is never asked for a negative amount

When a carried credit exceeds the month's charges, the amount to pay is floored
at zero and the leftover credit is shown on its own line.

## Who pays a bill, and whether it is passed on, are two questions

`lease_bill_terms` records both per bill type, because three cases exist:

| Case | We pay | Charged to tenant |
|---|---|---|
| The bill is ours | yes | no |
| Tenant pays through the rent | yes | yes |
| Tenant pays the provider directly | **no** | no |

`tenant_chargeable` alone cannot tell the first from the third, and the monthly
net was wrong for every direct-paid bill until `paid_by_landlord` was added.

Every bill type must be answered explicitly when a lease is created. There is
no default, because a wrong default silently becomes a wrong tenant statement.

## A payment records what it was for

On a lease that settles rent and bills separately, a payment is one row
carrying its `kind` (`rent` / `bills`), unique per `(lease_id, period_month,
kind)`.

The previous shape — one row per month with a `paid_rent` and a `paid_bills`
column, written by an upsert — meant recording a bills payment submitted the
rent field as 0 and wiped the rent already there. The two overwrote each other
until both were zero. A trigger now requires the kind on a split lease and
forbids it elsewhere, so the two balances can never stop summing to the
combined one.

## Property matching suggests, and only sometimes decides

In the order of the product brief:

1. A customer number already confirmed for that provider — **certain**
2. An identical normalised address — **certain**
3. Every word of a property's address present in the invoice's, including a
   block or apartment number — **suggests only**

Two properties sharing an address, or a match on the neighbourhood alone,
produce nothing rather than a guess. The three providers write the same address
three different ways, so the address is never enough on its own:

```
ток:  СОФИЯ, ж.к. БЕЛИТЕ БРЕЗИ, бл. 5, ап. 1
вода: 1680,КРАСНО СЕЛО,СОФИЯ,ж.к. Белите брези Бл:005 Ет:1 Ап:1
топло: София БЕЛИ БРЕЗИ 1680, бл.5 вх.1 ап.Апартамент 1
```

The first invoice from a provider is assigned by hand. That confirmation is
what teaches the customer number, and every later one is automatic.

"Customer number" means the number that belongs to the **property**, not the
person. Софийска вода prints a `КЛИЕНТСКИ НОМЕР` that is the landlord's own, and
it was identical on the invoices for two different houses, so a Драгалевци
invoice was written onto Шеовица without anyone being asked. The number that
follows the property is the `договорна сметка` on page two; Топлофикация's
equivalent is its `ДОГОВОРНА СМЕТКА`. A provider adapter must store the
per-property number or nothing.

## A bill is written without asking only when nothing is in doubt

Uploading a PDF creates the bill by itself only when the invoice was read
cleanly, the property match is `certain`, and the invoice total equals the
payable amount. Anything less goes to the form with the reason shown.

Extraction is untrusted input. It is validated before reaching the database and
a person still confirms it.

## Tenancy is enforced twice

Every table carries `organization_id` and RLS filters on it through
`public.is_org_member()`. Child tables additionally use a **composite foreign
key on `(id, organization_id)`**, so a landlord cannot attach a lease, bill or
document to another organization's record even with a hand-crafted insert.

Two things that bite:

- `ON DELETE SET NULL` on a composite key nulls *every* column in it, including
  the NOT NULL `organization_id`, which makes the delete fail instead of
  clearing the reference. Use `ON DELETE SET NULL (column)`.
- Views must be declared `WITH (security_invoker = true)` or they run as their
  owner and bypass RLS entirely.

## Only PostgreSQL adds money up

`lease_monthly_ledger` and `property_monthly_financials` do the arithmetic.
Both are grouped by currency, so EUR is never added to BGN, and a bill raised
in a currency the lease does not use is left out rather than converted.

## One place decides which month a charge belongs to

`lease_bill_charges` and `lease_expense_charges` carry the month. The ledger
aggregates those views and the tenant statement lists rows from them, so the
lines on a statement add up to its total by construction.

They did not, for a while. The statement selected its line items with a rule of
its own — `date_trunc('month', coalesce(period_start, due_date, created_at))` —
under a comment claiming it mirrored the ledger. On real data the two agreed for
almost nothing: in one month the ledger charged 73.39 and 48.05 on two leases
while the statement listed **no bill lines at all**, and bills with no period
fell back to `created_at` and landed in whatever month they were typed in.

A statement whose total cannot be explained by its own lines defeats the point
of having one. The fix was to delete the second rule rather than correct it: a
copy that has to be kept in step will eventually not be.

A test asserts the reconciliation per month, so the two cannot drift apart
again.

## An invoice that arrives by email is still untrusted input

The landlord forwards the provider's mail to an address of their own and the PDF
goes down exactly the path an uploaded one does. Three decisions shape it, two of
them the landlord's.

**The address is readable and editable, not a secret token.** So anyone who
guesses it can put a document into the account. That is accepted rather than
solved: the compensation is a cap of 50 mails per organization per 24 hours, PDFs
only, a size limit, and the address being changeable. What a stranger cannot do is
produce a bill.

**Anyone may send, but an unknown sender only reaches the review queue.** A
sender on `organization_inbound_senders` can have an invoice turned into a bill
with nobody looking at it; everyone else lands in `needs_review`.

**That last rule is enforced by the database, not by the route.** The obvious
version — refuse `status = 'confirmed'` — does not work, because the review form
writes confirmed bills too, so it would block the landlord from ever confirming
the very document that was sent to them for that purpose. The database therefore
has to know *how* a bill was written, which nothing recorded before:
`autoCreateBillFromDocument` and the form produced identical rows.
`bills.written_automatically` says a machine wrote it, and
`bills_auto_needs_known_sender` refuses that combination.

`inbound_emails.sender_known` is stored per email rather than looked up later, so
removing a sender from the list cannot retroactively invalidate a bill already
written.

**SPF and DKIM are deliberately not used to decide who sent something.**
Forwarding through Gmail breaks SPF, so the headers would reject exactly the mail
this feature exists to accept. The address plus the sender list is the check.

An invoice sent as a link rather than an attachment is not fetched. Following a
URL out of an unverified email is a request this app will not make; the journal
records it as `ignored` and the landlord uploads it by hand.

## The attachments never pass through the app

Vercel caps a request body at roughly 4.5 MB while `MAX_UPLOAD_BYTES` allows a
10 MB document, so a scanned invoice would not fit through a webhook that carried
it as JSON. The Cloudflare Worker asks the app where to put each PDF, uploads it
straight to Storage with a short-lived signed URL, and only then tells the app to
read it.

The same split keeps `SUPABASE_SERVICE_ROLE_KEY` in one environment. Uploading
with a signed token needs no RLS permissions, so the Worker holds only the anon
key, which is public anyway.

Every decision — whose invoice this is, whether the sender is trusted, whether a
bill may be written — stays in the app. The Worker parses MIME and moves bytes.

## A fixed monthly bill is written, not assumed

The building fee has no invoice to read, so it was typed in by hand every month
until October, when it was not, and the statement went out without it. A bill
created with "Повтаряй всеки месец" leaves a `recurring_bills` template behind,
and the daily cron writes a real bill from it on the 1st of every month.

Real rows, not a view that adds the charge on the fly. Every number already
comes from `bills`, and a second source of charges would be a second place
deciding what a tenant owes. A generated bill is dated the 1st, has no period
and no `charge_month_override`, so its month is whatever a hand-entered bill
with that date would get. It can be corrected or deleted like any other.

The template remembers the last month it wrote (`last_month`), not a start
date. A generated bill the landlord deletes therefore stays deleted, and a cron
that missed a day catches up rather than skipping. A template created from a
bill dated in the past starts after the current month, never before it, because
earlier months may already have been entered by hand.

Stopping is by hand. A template does not end with the lease, because the fee
does not either: the landlord pays it between tenants too.

## A statement goes out on a day chosen per tenant, and the landlord sees it first

The organization's rule - `statement_lead_days` before the lease's rent due day -
stays the default. `leases.statement_send_day` overrides it for one lease, chosen
from the tenant's profile, 1 to 28 so the day exists in every month. Leaving it
empty puts the lease back on the rule, so nothing changed for a lease nobody
touched. `lib/statement-schedule.ts` is the one place that works out the day; the
cron and the profile page both read it, so the date the page promises is the date
the cron mails.

The day before, the cron mails the landlord the same statement with a note on top
saying when it goes out and to whom. It goes to the reply-to address from
Settings when there is one, otherwise to the owner's login. The statement is
built again when it is actually sent, so whatever the landlord fixes that day is
in it.

The copies are recorded in `statement_previews`, not in `statement_sends`. That
table is what a tenant was told, and its one-success-per-month index is what
stops a tenant being mailed twice; a landlord's copy recorded there would count
as the tenant's statement and stop the real one.

A statement sent on the 1st has its copy on the last day of the month before,
when the ledger does not reach the new month unless something is already charged
in it. That copy says only when and to whom; the figures are on the link the next
morning.
