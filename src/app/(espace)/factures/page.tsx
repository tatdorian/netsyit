import { requireClientUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate, formatEur, formatNumber } from "@/lib/format";
import { periodLabel } from "@/lib/period";

export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const user = await requireClientUser();
  const invoices = await prisma.invoice.findMany({
    where: { clientId: user.client.id },
    include: { lines: { orderBy: { createdAt: "asc" } } },
    orderBy: { period: "desc" },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Factures</h1>
        <p className="text-sm text-slate-500">
          La facture du mois en cours s&apos;enrichit à chaque nouvelle carte. Le surplus data est ajouté à la clôture du mois.
        </p>
      </div>

      {invoices.length === 0 && <div className="card p-10 text-center text-sm text-slate-500">Aucune facture pour le moment.</div>}

      {invoices.map((inv) => (
        <section key={inv.id} className="card overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
            <div className="flex items-center gap-3">
              <h2 className="font-semibold capitalize">{periodLabel(inv.period)}</h2>
              {inv.status === "DRAFT" ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200">
                  En cours
                </span>
              ) : (
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
                  Émise{inv.finalizedAt ? ` le ${formatDate(inv.finalizedAt)}` : ""}
                </span>
              )}
            </div>
            <span className="text-lg font-semibold tabular-nums">{formatEur(inv.totalHtCents)} HT</span>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <tbody className="divide-y divide-slate-100">
                {inv.lines.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-2.5">{l.description}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums text-slate-500">
                      {formatNumber(l.quantity, 3)} × {formatEur(l.unitPriceCents)}
                    </td>
                    <td className="w-32 px-5 py-2.5 text-right tabular-nums">{formatEur(l.totalCents)}</td>
                  </tr>
                ))}
                {inv.lines.length === 0 && (
                  <tr><td className="px-5 py-3 text-slate-500">Aucune ligne pour l&apos;instant.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
