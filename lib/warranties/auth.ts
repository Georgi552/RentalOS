import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

// The warranties module is open to every signed-in account: a landlord, a
// tenant, or someone who only came for this. So it asks for a user and nothing
// more - not requireOrganization(), which would send a tenant away, and not
// requireTenant(), which would send a landlord away.
//
// One gate from the tenant side still applies: an account the landlord created
// must choose its own password before using anything.
//
// `home` is where the way back out of the module leads. A landlord belongs to an
// organization; anyone else is treated as a tenant, and /portal sorts out a
// revoked one on its own.
export async function requireWarrantyUser() {
  const { supabase, user } = await requireUser();

  if (user.app_metadata?.must_change_password === true) {
    redirect("/portal/password");
  }

  const { data: member } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  const home = member
    ? { href: "/dashboard", label: "Към наемите" }
    : { href: "/portal", label: "Към справката" };

  return { supabase, user, home };
}
