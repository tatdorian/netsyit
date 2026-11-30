import { requireClientUser } from "@/lib/auth";
import { getPricingConfig } from "@/lib/config";
import { prisma } from "@/lib/db";
import { getNetwo, getNetwoProductSku } from "@/lib/netwo";
import { MAX_SIMS_PER_ORDER } from "@/lib/services/sims";
import { OrderForm } from "./OrderForm";

export const dynamic = "force-dynamic";

export default async function OrderPage() {
  const user = await requireClientUser();
  const pricing = getPricingConfig();
  const currentSimCount = await prisma.sim.count({
    where: { clientId: user.client.id, status: { notIn: ["TERMINATED", "CANCELLED"] } },
  });
  // Pour savoir si l'eSIM est proposée et quel identifiant demander pour une SIM physique
  const product = await getNetwo()
    .findProduct(getNetwoProductSku())
    .catch((e) => {
      console.error("[netwo] catalogue indisponible", e);
      return null;
    });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Commander des cartes SIM</h1>
        <p className="text-sm text-slate-500">
          La commande est validée immédiatement : Netwo active les lignes en quelques minutes.
        </p>
      </div>
      {!user.client.siret && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Votre SIRET n&apos;est pas encore renseigné : contactez SYIT avant de commander.
        </div>
      )}
      <OrderForm
        maxQuantity={MAX_SIMS_PER_ORDER}
        simMonthlyPriceCents={pricing.simMonthlyPriceCents}
        includedDataGbPerSim={pricing.includedDataGbPerSim}
        overagePricePerGbCents={pricing.overagePricePerGbCents}
        currentSimCount={currentSimCount}
        esimAvailable={product?.esim ?? true}
        identifierLabel={product?.simIdentifierType === "nsce" ? "NSCE" : "ICCID"}
      />
    </div>
  );
}
