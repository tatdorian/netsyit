import { requireClientUser } from "@/lib/auth";
import { getPricingConfig } from "@/lib/config";
import { prisma } from "@/lib/db";
import { MAX_SIMS_PER_ORDER } from "@/lib/services/sims";
import { OrderForm } from "./OrderForm";

export default async function OrderPage() {
  const user = await requireClientUser();
  const pricing = getPricingConfig();
  const currentSimCount = await prisma.sim.count({
    where: { clientId: user.client.id, status: { not: "TERMINATED" } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Commander des cartes SIM</h1>
        <p className="text-sm text-slate-500">
          La commande est validée immédiatement et transmise à Netwo, qui active les lignes et vous envoie les cartes.
        </p>
      </div>
      <OrderForm
        maxQuantity={MAX_SIMS_PER_ORDER}
        simMonthlyPriceCents={pricing.simMonthlyPriceCents}
        includedDataGbPerSim={pricing.includedDataGbPerSim}
        overagePricePerGbCents={pricing.overagePricePerGbCents}
        currentSimCount={currentSimCount}
        defaultShippingName={user.client.name}
      />
    </div>
  );
}
