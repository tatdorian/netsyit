"use client";

import { useActionState } from "react";
import { createClientAction } from "./actions";

const FIELDS = [
  { name: "name", label: "Raison sociale", type: "text" },
  { name: "tiimeClientId", label: "ID client Tiime", type: "text" },
  { name: "netwoAccountId", label: "ID compte Netwo (optionnel)", type: "text" },
  { name: "userName", label: "Nom du contact", type: "text" },
  { name: "userEmail", label: "Email de connexion", type: "email" },
  { name: "userPassword", label: "Mot de passe provisoire", type: "password" },
] as const;

export function CreateClientForm() {
  const [state, action, pending] = useActionState(createClientAction, undefined);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      {FIELDS.map((f) => (
        <div key={f.name}>
          <label className="label" htmlFor={f.name}>{f.label}</label>
          <input
            id={f.name}
            name={f.name}
            type={f.type}
            className="input"
            defaultValue={state?.ok ? undefined : state?.values?.[f.name]}
            required={f.name !== "netwoAccountId"}
            autoComplete={f.type === "password" ? "new-password" : "off"}
          />
          {state?.fieldErrors?.[f.name]?.[0] && (
            <p className="mt-1 text-xs text-red-600">{state.fieldErrors[f.name]![0]}</p>
          )}
        </div>
      ))}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{pending ? "Création…" : "Créer le client"}</button>
        {state?.error && <span className="text-sm text-red-600">{state.error}</span>}
        {state?.ok && <span className="text-sm text-emerald-700">Client créé.</span>}
      </div>
    </form>
  );
}
