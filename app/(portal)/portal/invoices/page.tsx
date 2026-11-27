import { InvoiceMonths, loadInvoiceMonths } from "@/components/tenant-invoices";
import { requireTenant } from "@/lib/auth";

export default async function PortalInvoicesPage() {
  const { supabase, tenantId } = await requireTenant();
  const invoices = await loadInvoiceMonths(supabase, tenantId);

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">Фактури</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Всички документи за ток, вода и други услуги, обобщени по месеци. Разгънете
        месец, за да видите отделните фактури.
      </p>
      <InvoiceMonths {...invoices} />
    </div>
  );
}
