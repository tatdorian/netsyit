import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import { requireClientUser } from "@/lib/auth";
import { formatData, formatDate, formatNumber } from "@/lib/format";
import { currentPeriod, periodLabel } from "@/lib/period";
import { getClientOverview } from "@/lib/services/overview";
import { nextTerminationDate } from "@/lib/services/sims";
import { SimActions } from "./SimActions";
import { SimLabel } from "./SimLabel";

export const dynamic = "force-dynamic";

export default async function SimsPage({
  searchParams,
}: {
  searchParams: Promise<{ resiliees?: string; commande?: string; n?: string }>;
}) {
  const params = await searchParams;
  const user = await requireClientUser();
  const period = currentPeriod();
  const o = await getClientOverview(user.client.id, period);
  const showClosed = params.resiliees === "1";
  const closed = (s: string) => s === "TERMINATED" || s === "CANCELLED";
  const rows = [...o.rows]
    .filter((r) => showClosed || !closed(r.status))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const terminationLabel = formatDate(nextTerminationDate().date);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Mes cartes SIM</h1>
          <p className="text-sm text-slate-500">
            {rows.length} carte(s) · consommation de {periodLabel(period)}
            {o.lastSyncAt && <> · données Netwo du {formatDate(o.lastSyncAt)} à {o.lastSyncAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</>}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={showClosed ? "/sims" : "/sims?resiliees=1"} className="btn-secondary">
            {showClosed ? "Masquer les résiliées" : `Voir les résiliées (${o.counts.terminated})`}
          </Link>
          <Link href="/commander" className="btn-primary">Commander</Link>
        </div>
      </div>

      {params.commande === "ok" && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          Commande validée : {params.n ?? "vos"} ligne(s) en cours d&apos;activation chez Netwo (quelques minutes).
          Pour une eSIM, le QR code d&apos;installation apparaît sur la fiche de la carte dès qu&apos;elle est prête.
        </div>
      )}

      {o.syncError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Netwo n&apos;a pas répondu : les statuts et consommations affichés sont les derniers connus.
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Carte</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="px-4 py-3 text-right font-medium">Data</th>
              <th className="px-4 py-3 text-right font-medium">Appels</th>
              <th className="px-4 py-3 text-right font-medium">SMS</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  Aucune carte SIM. <Link href="/commander" className="text-brand-600 hover:underline">Commandez vos premières cartes</Link>.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.id} className={closed(r.status) ? "opacity-60" : undefined}>
                <td className="px-4 py-3">
                  <SimLabel simId={r.id} label={r.label} disabled={closed(r.status)} />
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    {r.msisdn ?? "Numéro attribué à l'activation"}
                    {r.iccid && <span className="ml-2 text-slate-400">ICCID {r.iccid}</span>}
                  </div>
                  <div className="text-xs text-slate-400">
                    {r.type === "ESIM" ? "eSIM" : "SIM physique"} · commandée le {formatDate(r.createdAt)} ·{" "}
                    <Link href={`/sims/${r.id}`} className="text-brand-600 hover:underline">
                      {r.type === "ESIM" && r.hasEsimCode ? "QR code eSIM" : "Détails"}
                    </Link>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={r.status} />
                  {r.status === "TERMINATION_SCHEDULED" && r.terminatedAt && (
                    <div className="mt-1 text-xs text-slate-500">au {formatDate(r.terminatedAt)}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{formatData(r.dataMb)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatNumber(r.voiceMinutes, 0)} min</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatNumber(r.smsCount, 0)}</td>
                <td className="px-4 py-3">
                  <SimActions
                    simId={r.id}
                    status={r.status}
                    name={r.label || r.msisdn || "sans nom"}
                    terminationLabel={terminationLabel}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        Appels : minutes émises · SMS : messages envoyés. La data inclut toutes les zones (France, Europe/DOM).
      </p>
    </div>
  );
}
