import Link from "next/link";
import { signOut } from "../(auth)/actions";
import { Logo } from "@/components/brand";
import { Icon } from "@/components/icons";
import { SidebarNav, TabNav } from "@/components/nav";
import { WARRANTY_NAV } from "@/components/warranties/nav-items";
import { requireWarrantyUser } from "@/lib/warranties/auth";

// The warranties module's own shell. A route group of its own rather than a
// section of (dashboard) or (portal): those layouts admit only a landlord or
// only a tenant, and this module is for both. The frame is the same as theirs so
// moving between them does not feel like another site.
export default async function WarrantiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, home } = await requireWarrantyUser();

  const backLink = (
    <Link
      href={home.href}
      className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[var(--sidebar-fg)] hover:bg-white/5 hover:text-white"
    >
      <span aria-hidden="true" className="w-[18px] text-center text-brand-300/70">
        ←
      </span>
      {home.label}
    </Link>
  );

  return (
    <div className="flex min-h-full flex-1">
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-[var(--sidebar)] px-4 py-5 lg:flex">
        <Logo href="/warranties" tone="dark" size={28} className="px-2" />
        <p className="mt-3 px-2 text-xs font-semibold tracking-wide text-brand-300 uppercase">
          Покупки и гаранции
        </p>

        <div className="mt-6 flex-1 overflow-y-auto">
          {/* exactRoot: otherwise "Начало" lights up on every page beneath it. */}
          <SidebarNav items={WARRANTY_NAV} exactRoot="/warranties" />
        </div>

        <div className="mt-4 border-t border-white/10 pt-4">
          {backLink}
          <p className="mt-2 truncate px-3 text-xs text-[var(--sidebar-fg)] opacity-80">
            {user.email}
          </p>
          <form action={signOut} className="mt-2">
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
          <div className="flex items-center gap-2">
            <Logo href="/warranties" tone="dark" size={24} />
            <Link
              href={home.href}
              className="ml-auto flex min-h-10 items-center rounded-lg px-3 text-sm font-medium text-[var(--sidebar-fg)] hover:bg-white/10 hover:text-white"
            >
              ← {home.label}
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                title={user.email ?? undefined}
                className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-[var(--sidebar-fg)] hover:bg-white/10 hover:text-white"
              >
                <Icon name="logout" className="h-4 w-4" />
                Изход
              </button>
            </form>
          </div>
          <div className="mt-3">
            <TabNav items={WARRANTY_NAV} exactRoot="/warranties" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 2xl:max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
