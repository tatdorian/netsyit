import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { logoutAction } from "./actions";
import { NavLink } from "./NavLink";

export default async function EspaceLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">S</span>
            <span>SYIT <span className="font-normal text-slate-500">Cartes SIM</span></span>
          </Link>
          <nav className="-mx-1 flex flex-1 gap-1 overflow-x-auto">
            {user.client && (
              <>
                <NavLink href="/tableau-de-bord">Tableau de bord</NavLink>
                <NavLink href="/sims">Mes cartes SIM</NavLink>
                <NavLink href="/commander">Commander</NavLink>
                <NavLink href="/factures">Factures</NavLink>
              </>
            )}
            {user.role === "ADMIN" && <NavLink href="/admin/clients">Administration</NavLink>}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-right sm:block">
              <span className="block font-medium">{user.name}</span>
              <span className="block text-xs text-slate-500">{user.client?.name ?? "Administrateur SYIT"}</span>
            </span>
            <form action={logoutAction}>
              <button className="btn-secondary btn-sm">Déconnexion</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}
