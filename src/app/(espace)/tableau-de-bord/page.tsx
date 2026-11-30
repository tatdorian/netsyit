import Link from "next/link";
import { PoolGauge } from "@/components/PoolGauge";
import { StatCard } from "@/components/StatCard";
import { requireClientUser } from "@/lib/auth";
import { formatData, formatEur, formatNumber } from "@/lib/format";
import { currentPeriod, periodLabel } from "@/lib/period";
import { getClientOverview } from "@/lib/services/overview";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireClientUser();
  const period = currentPeriod();
  const o = await getClientOverview(user.client.id, period);
  const top = [...o.rows].filter((r) => r.billed).sort((a, b) => b.dataMb - a.dataMb).slice(0, 5);
  const maxMb = Math.max(1, ...top.map((r) => r.dataMb));
  const inService = o.counts.active + o.counts.pending + o.counts.suspended + o.counts.terminationScheduled;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Tableau de bord</h1>
          <p className="text-sm text-slate-500">
            {user.client.name} · consommation de {periodLabel(period)}
          </p>
        </div>
        <Link href="/commander" className="btn-primary">Commander des cartes SIM</Link>
      </div>

      {o.syncError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          La consommation n&apos;a pas pu être mise à jour depuis Netwo. Les chiffres affichés sont les derniers connus.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Cartes SIM en service"
          value={inService}
          hint={[
            `${o.counts.active} active(s)`,
            o.counts.pending ? `${o.counts.pending} en activation` : null,
            o.counts.suspended ? `${o.counts.suspended} suspendue(s)` : null,
            o.counts.terminationScheduled ? `${o.counts.terminationScheduled} en résiliation` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        />
        <StatCard label="Data consommée" value={formatData(o.totals.dataMb)} hint={`${formatNumber(o.bill.includedGb)} Go inclus au total`} />
        <StatCard
          label="Appels · SMS"
          value={`${formatNumber(o.totals.voiceMinutes, 0)} min`}
          hint={`${formatNumber(o.totals.smsCount, 0)} SMS envoyés`}
        />
        <StatCard label="Estimation du mois (HT)" value={formatEur(o.bill.totalCents)} hint="Montant définitif en fin de mois" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card p-6 lg:col-span-3">
          <h2 className="font-semibold">Data mutualisée</h2>
          <p className="mb-5 mt-1 text-sm text-slate-500">
            Chaque carte apporte {formatNumber(o.pricing.includedDataGbPerSim)} Go au pot commun.
            Seul le dépassement du total est facturé ({formatEur(o.pricing.overagePricePerGbCents)} HT / Go).
          </p>
          <PoolGauge usedGb={o.bill.usedGb} includedGb={o.bill.includedGb} />

          <dl className="mt-6 divide-y divide-slate-100 text-sm">
            <div className="flex justify-between py-2">
              <dt className="text-slate-600">
                Abonnements ({o.bill.billedSimCount} × {formatEur(o.pricing.simMonthlyPriceCents)})
              </dt>
              <dd className="tabular-nums">{formatEur(o.bill.subscriptionCents)}</dd>
            </div>
            <div className="flex justify-between py-2">
              <dt className="text-slate-600">
                Surplus data
                {o.bill.billableOverageGb > 0 &&
                  ` (${formatNumber(o.bill.billableOverageGb)} Go × ${formatEur(o.pricing.overagePricePerGbCents)})`}
              </dt>
              <dd className="tabular-nums">{formatEur(o.bill.overageCents)}</dd>
            </div>
            <div className="flex justify-between py-2 font-semibold">
              <dt>Total estimé HT</dt>
              <dd className="tabular-nums">{formatEur(o.bill.totalCents)}</dd>
            </div>
          </dl>
        </section>

        <section className="card p-6 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Plus gros consommateurs</h2>
            <Link href="/sims" className="text-sm text-brand-600 hover:underline">Tout voir</Link>
          </div>
          {top.length === 0 ? (
            <p className="text-sm text-slate-500">Aucune carte SIM pour le moment.</p>
          ) : (
            <ul className="space-y-3">
              {top.map((r) => (
                <li key={r.id}>
                  <div className="flex justify-between text-sm">
                    <span className="truncate pr-2">{r.label || r.msisdn || "Carte en cours d'activation"}</span>
                    <span className="tabular-nums text-slate-600">{formatData(r.dataMb)}</span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                    <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(r.dataMb / maxMb) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
