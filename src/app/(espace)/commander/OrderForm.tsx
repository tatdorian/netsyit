"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { formatEur, formatNumber } from "@/lib/format";
import { orderAction } from "./actions";

interface Props {
  maxQuantity: number;
  simMonthlyPriceCents: number;
  includedDataGbPerSim: number;
  overagePricePerGbCents: number;
  currentSimCount: number;
  esimAvailable: boolean;
  identifierLabel: "ICCID" | "NSCE";
}

function FieldError({ errors }: { errors?: string[] }) {
  return errors?.length ? <p className="mt-1 text-xs text-red-600">{errors[0]}</p> : null;
}

export function OrderForm(p: Props) {
  const [state, action, pending] = useActionState(orderAction, undefined);
  const [simType, setSimType] = useState<"ESIM" | "PHYSICAL">(
    (state?.values?.simType as "ESIM" | "PHYSICAL") ?? (p.esimAvailable ? "ESIM" : "PHYSICAL"),
  );
  const [qty, setQty] = useState(1);
  const [identifiers, setIdentifiers] = useState(state?.values?.identifiers ?? "");
  const fe = state?.fieldErrors ?? {};

  const count =
    simType === "ESIM"
      ? Number.isFinite(qty) ? Math.min(Math.max(qty, 0), p.maxQuantity) : 0
      : identifiers.split(/[\s,;]+/).filter(Boolean).length;
  const totalSims = p.currentSimCount + count;

  if (state?.partial && state.partial.created > 0) {
    return (
      <div className="card space-y-4 p-6">
        <h2 className="font-semibold">Commande partiellement acceptée</h2>
        <p className="text-sm">
          <strong>{state.partial.created}</strong> carte(s) en cours d&apos;activation. Les cartes suivantes ont été refusées par Netwo :
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-red-700">
          {state.partial.errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
        <div className="flex gap-2">
          <Link href="/sims" className="btn-primary">Voir mes cartes</Link>
          {/* Rechargement complet pour repartir d'un formulaire vierge */}
          <a href="/commander" className="btn-secondary">Nouvelle commande</a>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-5">
      <div className="card space-y-6 p-6 lg:col-span-3">
        <fieldset>
          <legend className="label">Type de carte</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { v: "ESIM" as const, title: "eSIM", desc: "Activée à distance, installation par QR code.", disabled: !p.esimAvailable },
              { v: "PHYSICAL" as const, title: "SIM physique", desc: `Carte déjà en votre possession, identifiée par son ${p.identifierLabel}.`, disabled: false },
            ].map((o) => (
              <label
                key={o.v}
                className={`cursor-pointer rounded-lg border p-3 text-sm transition ${
                  simType === o.v ? "border-brand-500 bg-brand-50 ring-2 ring-brand-100" : "border-slate-300 hover:bg-slate-50"
                } ${o.disabled ? "cursor-not-allowed opacity-50" : ""}`}
              >
                <input
                  type="radio"
                  name="simType"
                  value={o.v}
                  className="sr-only"
                  checked={simType === o.v}
                  disabled={o.disabled}
                  onChange={() => setSimType(o.v)}
                />
                <span className="font-medium">{o.title}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{o.disabled ? "Non disponible sur l'offre" : o.desc}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {simType === "ESIM" ? (
          <div>
            <label className="label" htmlFor="quantity">Nombre d&apos;eSIM</label>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary" onClick={() => setQty((q) => Math.max(1, (q || 1) - 1))} aria-label="Moins">−</button>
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
            <p className="mt-2 text-xs text-slate-500">
              Chaque eSIM aura son QR code d&apos;installation sur sa fiche, quelques minutes après la commande.
            </p>
          </div>
        ) : (
          <div>
            <label className="label" htmlFor="identifiers">Numéros {p.identifierLabel} des cartes à activer</label>
            <textarea
              id="identifiers"
              name="identifiers"
              rows={6}
              className="input font-mono"
              placeholder={"8933203219901234567\n8933203219901234568"}
              value={identifiers}
              onChange={(e) => setIdentifiers(e.target.value)}
              required
            />
            <FieldError errors={fe.identifiers} />
            <p className="mt-1 text-xs text-slate-500">
              Un numéro par ligne. Il est imprimé sur la carte SIM et sur son support.
            </p>
          </div>
        )}
      </div>

      <aside className="card h-fit space-y-4 p-6 lg:col-span-2">
        <h2 className="font-semibold">Récapitulatif</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-600">{count} × abonnement mensuel</dt>
            <dd className="tabular-nums">{formatEur(count * p.simMonthlyPriceCents)} HT / mois</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Frais de mise en service</dt>
            <dd>Offerts</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-600">Data ajoutée au pot commun</dt>
            <dd className="tabular-nums">+{formatNumber(count * p.includedDataGbPerSim)} Go</dd>
          </div>
        </dl>
        <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
          Après cette commande : <strong>{totalSims} carte(s)</strong>, soit{" "}
          <strong>{formatNumber(totalSims * p.includedDataGbPerSim)} Go</strong> de data partagés entre toutes vos cartes.
          Au-delà : {formatEur(p.overagePricePerGbCents)} HT / Go. L&apos;abonnement est ajouté à votre facture du mois.
        </div>
        {state?.error && (
          <div className="text-sm text-red-600">
            <p>{state.error}</p>
            {state.partial?.errors.length ? (
              <ul className="mt-1 list-disc pl-5 text-xs">{state.partial.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            ) : null}
          </div>
        )}
        <button className="btn-primary w-full" disabled={pending || count < 1}>
          {pending ? "Activation en cours…" : `Valider la commande (${count} carte${count > 1 ? "s" : ""})`}
        </button>
      </aside>
    </form>
  );
}
