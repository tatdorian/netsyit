"use client";

import { useActionState, useState } from "react";
import { formatEur, formatNumber } from "@/lib/format";
import { orderAction } from "./actions";

interface Props {
  maxQuantity: number;
  simMonthlyPriceCents: number;
  includedDataGbPerSim: number;
  overagePricePerGbCents: number;
  currentSimCount: number;
  defaultShippingName: string;
}

function FieldError({ errors }: { errors?: string[] }) {
  return errors?.length ? <p className="mt-1 text-xs text-red-600">{errors[0]}</p> : null;
}

export function OrderForm(p: Props) {
  const [state, action, pending] = useActionState(orderAction, undefined);
  const [qty, setQty] = useState(1);
  const safeQty = Number.isFinite(qty) ? Math.min(Math.max(qty, 0), p.maxQuantity) : 0;
  const fe = state?.fieldErrors ?? {};
  const totalSims = p.currentSimCount + safeQty;

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-5">
      <div className="card space-y-5 p-6 lg:col-span-3">
        <div>
          <label className="label" htmlFor="quantity">Nombre de cartes SIM</label>
          <div className="flex items-center gap-2">
            <button type="button" className="btn-secondary" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Moins">−</button>
            <input
              id="quantity"
              name="quantity"
              type="number"
              min={1}
              max={p.maxQuantity}
              className="input w-24 text-center"
              value={Number.isFinite(qty) ? qty : ""}
              onChange={(e) => setQty(e.target.valueAsNumber)}
              required
            />
            <button type="button" className="btn-secondary" onClick={() => setQty((q) => Math.min(p.maxQuantity, (q || 0) + 1))} aria-label="Plus">+</button>
          </div>
          <FieldError errors={fe.quantity} />
        </div>

        <fieldset className="space-y-4">
          <legend className="mb-2 text-sm font-semibold">Adresse de livraison</legend>
          <p className="-mt-1 text-xs text-slate-500">Les cartes SIM physiques sont expédiées directement par Netwo.</p>
          <div>
            <label className="label" htmlFor="shippingName">Destinataire</label>
            <input id="shippingName" name="shippingName" className="input" defaultValue={state?.values?.shippingName ?? p.defaultShippingName} required />
            <FieldError errors={fe.shippingName} />
          </div>
          <div>
            <label className="label" htmlFor="shippingAddress">Adresse</label>
            <input id="shippingAddress" name="shippingAddress" className="input" defaultValue={state?.values?.shippingAddress} autoComplete="street-address" required />
            <FieldError errors={fe.shippingAddress} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="shippingZip">Code postal</label>
              <input id="shippingZip" name="shippingZip" className="input" inputMode="numeric" maxLength={5} defaultValue={state?.values?.shippingZip} autoComplete="postal-code" required />
              <FieldError errors={fe.shippingZip} />
            </div>
            <div className="col-span-2">
              <label className="label" htmlFor="shippingCity">Ville</label>
              <input id="shippingCity" name="shippingCity" className="input" defaultValue={state?.values?.shippingCity} autoComplete="address-level2" required />
              <FieldError errors={fe.shippingCity} />
            </div>
          </div>
        </fieldset>
      </div>

      <aside className="card h-fit space-y-4 p-6 lg:col-span-2">
        <h2 className="font-semibold">Récapitulatif</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">{safeQty} × abonnement mensuel</dt>
            <dd className="tabular-nums">{formatEur(safeQty * p.simMonthlyPriceCents)} HT / mois</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Frais de mise en service</dt>
            <dd>Offerts</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Data ajoutée au pot commun</dt>
            <dd className="tabular-nums">+{formatNumber(safeQty * p.includedDataGbPerSim)} Go</dd>
          </div>
        </dl>
        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          Après cette commande : <strong>{totalSims} carte(s)</strong>, soit{" "}
          <strong>{formatNumber(totalSims * p.includedDataGbPerSim)} Go</strong> de data partagés entre toutes vos cartes.
          Au-delà : {formatEur(p.overagePricePerGbCents)} HT / Go. L&apos;abonnement est ajouté à votre facture du mois.
        </div>
        {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
        <button className="btn-primary w-full" disabled={pending || safeQty < 1}>
          {pending ? "Commande en cours…" : `Valider la commande (${safeQty} carte${safeQty > 1 ? "s" : ""})`}
        </button>
      </aside>
    </form>
  );
}
