import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatEur } from "@/lib/format";
import { currentPeriod, periodLabel, previousPeriod } from "@/lib/period";
import { CloseMonthButton } from "./CloseMonthButton";
import { CreateClientForm } from "./CreateClientForm";

export const dynamic = "force-dynamic";

export default async function AdminClientsPage() {
  await requireAdmin();
  const period = currentPeriod();
  const clients = await prisma.client.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { sims: { where: { status: { notIn: ["TERMINATED", "CANCELLED"] } } } } },
      invoices: { where: { period } },
      users: { select: { email: true }, take: 1 },
    },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">Administration</h1>
        <p className="text-sm text-slate-500">Clients SYIT, cartes en service et facturation de {periodLabel(period)}.</p>
      </div>

      <section className="card overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Client</th>
              <th className="px-4 py-3 font-medium">ID Tiime / SIRET</th>
              <th className="px-4 py-3 text-right font-medium">SIM en service</th>
              <th className="px-4 py-3 text-right font-medium">Facture en cours (HT)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {clients.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">Aucun client.</td></tr>
            )}
            {clients.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3">
                  <div className="font-medium">{c.name}</div>
                  <div className="text-xs text-slate-500">{c.users[0]?.email}</div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-slate-600">
                  {c.tiimeClientId}
                  <br />
                  {c.siret ?? <span className="text-red-600">SIRET manquant</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{c._count.sims}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {c.invoices[0] ? formatEur(c.invoices[0].totalHtCents) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-6">
        <h2 className="mb-4 font-semibold">Nouveau client</h2>
        <CreateClientForm />
      </section>

      <section className="card p-6">
        <h2 className="font-semibold">Clôture mensuelle</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">
          À lancer en début de mois (ou automatiquement via <code className="text-xs">/api/cron/close-month</code>) :
          ajoute le surplus data, valide les factures dans Tiime et ouvre celles du mois suivant.
        </p>
        <CloseMonthButton periodName={periodLabel(previousPeriod(period))} />
      </section>
    </div>
  );
}
