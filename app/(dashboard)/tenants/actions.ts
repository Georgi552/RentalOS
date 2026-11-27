"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrganization } from "@/lib/auth";

export type TenantFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
};

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

function parse(formData: FormData) {
  const values = {
    first_name: text(formData, "first_name"),
    last_name: text(formData, "last_name"),
    email: text(formData, "email"),
    phone: text(formData, "phone"),
    notes: text(formData, "notes"),
  };

  const fieldErrors: Record<string, string> = {};

  if (!values.first_name) fieldErrors.first_name = "Името е задължително.";
  else if (values.first_name.length > 80) fieldErrors.first_name = "Да е под 80 символа.";

  if (!values.last_name) fieldErrors.last_name = "Фамилията е задължителна.";
  else if (values.last_name.length > 80) fieldErrors.last_name = "Да е под 80 символа.";

  if (values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) {
    fieldErrors.email = "Това не изглежда като имейл адрес.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false as const, state: { fieldErrors, values } };
  }

  return {
    ok: true as const,
    data: {
      first_name: values.first_name,
      last_name: values.last_name,
      email: values.email || null,
      phone: values.phone || null,
      notes: values.notes || null,
    },
    values,
  };
}

export async function createTenant(
  _prev: TenantFormState,
  formData: FormData,
): Promise<TenantFormState> {
  const parsed = parse(formData);
  if (!parsed.ok) return parsed.state;

  const { supabase, organizationId } = await requireOrganization();

  const { data, error } = await supabase
    .from("tenants")
    .insert({ ...parsed.data, organization_id: organizationId })
    .select("id")
    .single();

  if (error) return { error: error.message, values: parsed.values };

  revalidatePath("/tenants");
  redirect(`/tenants/${data.id}`);
}

export async function updateTenant(
  id: string,
  _prev: TenantFormState,
  formData: FormData,
): Promise<TenantFormState> {
  const parsed = parse(formData);
  if (!parsed.ok) return parsed.state;

  const { supabase, organizationId } = await requireOrganization();

  const { error } = await supabase
    .from("tenants")
    .update(parsed.data)
    .eq("id", id)
    .eq("organization_id", organizationId);

  if (error) return { error: error.message, values: parsed.values };

  revalidatePath("/tenants");
  revalidatePath(`/tenants/${id}`);
  redirect(`/tenants/${id}`);
}

export async function deleteTenant(id: string) {
  const { supabase, organizationId } = await requireOrganization();

  const { error } = await supabase
    .from("tenants")
    .delete()
    .eq("id", id)
    .eq("organization_id", organizationId);

  if (error) {
    // leases_tenant_fkey is ON DELETE RESTRICT, so the database refuses to
    // remove a tenant that still has lease history.
    const message =
      error.code === "23503"
        ? "Този наемател има договори. Изтрий договорите първо."
        : error.message;
    redirect(`/tenants/${id}?error=${encodeURIComponent(message)}`);
  }

  revalidatePath("/tenants");
  redirect("/tenants");
}

export type SendDayState = { ok?: boolean; error?: string };

// The day of the month this lease's statement is mailed. Empty puts the lease
// back on the organization's rule (lib/statement-schedule.ts).
export async function setStatementSendDay(
  _prev: SendDayState,
  formData: FormData,
): Promise<SendDayState> {
  const leaseId = text(formData, "lease_id");
  const raw = text(formData, "statement_send_day");
  const day = raw === "" ? null : Number(raw);

  if (!leaseId) return { error: "Липсва договор." };
  if (day !== null && (!Number.isInteger(day) || day < 1 || day > 28)) {
    return { error: "Денят трябва да е между 1 и 28." };
  }

  const { supabase, organizationId } = await requireOrganization();

  const { data, error } = await supabase
    .from("leases")
    .update({ statement_send_day: day })
    .eq("id", leaseId)
    .eq("organization_id", organizationId)
    .select("tenant_id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!data) return { error: "Договорът не е намерен." };

  revalidatePath(`/tenants/${data.tenant_id}`);
  return { ok: true };
}
