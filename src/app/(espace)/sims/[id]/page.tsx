import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { StatusBadge } from "@/components/StatusBadge";
import { requireClientUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function SimDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireClientUser();
  const sim = await prisma.sim.findFirst({ where: { id, clientId: user.client.id } });
  if (!sim) notFound();

  const qrSvg = sim.esimActivationCode
    ? await QRCode.toString(sim.esimActivationCode, { type: "svg", margin: 1, errorCorrectionLevel: "M" })
    : null;

  const rows: [string, React.ReactNode][] = [
    ["Numéro", sim.msisdn ?? "Attribué à l'activation"],
    ["Type", sim.type === "ESIM" ? "eSIM" : "SIM physique"],
    ["ICCID", sim.iccid ?? "—"],
    ["Commandée le", formatDate(sim.createdAt)],
    ["Activée le", sim.activatedAt ? formatDate(sim.activatedAt) : "—"],
    ["Résiliation", sim.terminatedAt ? `au ${formatDate(sim.terminatedAt)}` : "—"],
  ];

  return (
    <div className="space-y-6">
      <Link href="/sims" className="text-sm text-brand-600 hover:underline">← Mes cartes SIM</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{sim.label || sim.msisdn || "Carte SIM"}</h1>
        <StatusBadge status={sim.status} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="card p-6">
          <h2 className="mb-3 font-semibold">Informations</h2>
          <dl className="divide-y divide-slate-100 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2">
                <dt className="text-slate-500">{k}</dt>
                <dd className="break-all text-right font-mono text-xs sm:text-sm">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {sim.type === "ESIM" && (
          <section className="card p-6">
            <h2 className="font-semibold">Installer l&apos;eSIM</h2>
            {qrSvg ? (
              <>
                <p className="mt-1 text-sm text-slate-500">
                  Sur le téléphone : Réglages → Données cellulaires / Réseau mobile → Ajouter une eSIM, puis scannez ce code.
                  Il ne peut servir qu&apos;une seule fois.
                </p>
                <div
                  className="mx-auto mt-4 w-56 rounded-lg bg-white p-2 ring-1 ring-slate-200"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
                <details className="mt-4 text-xs text-slate-500">
                  <summary className="cursor-pointer">Saisie manuelle</summary>
                  <code className="mt-2 block break-all rounded bg-slate-50 p-2">{sim.esimActivationCode}</code>
                </details>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                Le QR code apparaîtra ici dès que Netwo aura terminé l&apos;activation (quelques minutes).
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
