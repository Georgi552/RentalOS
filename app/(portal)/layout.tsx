import { signOut } from "../(auth)/actions";
import { Logo } from "@/components/brand";
import { Icon } from "@/components/icons";
import { SidebarNav, TabNav, type NavItem } from "@/components/nav";
import { requireUser } from "@/lib/auth";

const navItems: NavItem[] = [
  { href: "/portal", label: "Справка", icon: "statement" },
  { href: "/portal/invoices", label: "Фактури", icon: "bills" },
  // A separate module with its own shell (app/(warranties)), open to tenants too.
  { href: "/warranties", label: "Покупки и гаранции", icon: "warranty" },
];

// The tenant's shell. requireUser() and nothing more: the two gates that decide
// what a tenant may see - the forced password change and the lease lookup - live
// in requireTenant(), because a layout cannot tell which page it is wrapping and
// would guard the very pages it needs to send people to.
//
// The same frame as the landlord's: a sidebar from lg up, a top bar below it.
// The report's table is ten columns wide, which a narrow centred column could
// not hold.
export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = await requireUser();

  return (
    <div className="flex min-h-full flex-1">
      <aside className="no-print sticky top-0 hidden h-dvh w-60 shrink-0 flex-col bg-[var(--sidebar)] px-4 py-5 lg:flex">
        <Logo href="/portal" tone="dark" size={28} className="px-2" />

        <div className="mt-8 flex-1 overflow-y-auto">
          {/* SidebarNav treats a link as active on everything beneath it, which
              would light up "Справка" on /portal/invoices too. */}
          <SidebarNav items={navItems} exactRoot="/portal" />
        </div>

        <div className="mt-4 border-t border-white/10 pt-4">
          <p className="flex items-center gap-3 truncate px-3 text-sm text-[var(--sidebar-fg)] opacity-90">
            <Icon name="user" className="h-[18px] w-[18px] shrink-0 text-brand-300/70" />
            <span className="truncate">{user.email}</span>
          </p>
          <form action={signOut} className="mt-1">
            <button
              type="submit"
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[var(--sidebar-fg)] hover:bg-white/5 hover:text-white"
            >
              <Icon name="logout" className="h-[18px] w-[18px] text-brand-300/70" />
              Изход
            </button>
          </form>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print bg-[var(--sidebar)] px-4 pt-3 pb-2 sm:px-6 lg:hidden">
          {/* ml-auto rather than justify-between: globals.css stacks every
              .flex.items-center.justify-between into a column on phones. */}
          <div className="flex items-center gap-4">
            <Logo href="/portal" tone="dark" size={24} />
            <span className="ml-auto hidden min-w-0 truncate text-sm text-[var(--sidebar-fg)] opacity-80 sm:inline">
              {user.email}
            </span>
            <form action={signOut} className="ml-auto sm:ml-0">
              <button
                type="submit"
                className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[var(--sidebar-fg)] hover:bg-white/10 hover:text-white"
              >
                <Icon name="logout" className="h-4 w-4" />
                Изход
              </button>
            </form>
          </div>
          <div className="mt-3">
            <TabNav items={navItems} exactRoot="/portal" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 2xl:max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
