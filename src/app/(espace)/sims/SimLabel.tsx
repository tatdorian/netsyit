"use client";

import { useState, useTransition } from "react";
import { renameSimAction } from "./actions";

export function SimLabel({ simId, label, disabled }: { simId: string; label: string | null; disabled: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(label ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setEditing(true)}
        className="group text-left disabled:cursor-default"
        title={disabled ? undefined : "Renommer"}
      >
        <span className={label ? "font-medium" : "italic text-slate-400"}>{label || "Sans nom"}</span>
        {!disabled && <span className="ml-1 text-xs text-slate-400 opacity-0 group-hover:opacity-100">✎</span>}
      </button>
    );
  }

  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await renameSimAction(simId, value);
          if (res.error) setError(res.error);
          else setEditing(false);
        });
      }}
    >
      <input
        autoFocus
        className="input w-40 py-1"
        value={value}
        maxLength={80}
        placeholder="Ex : Véhicule 12"
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
      />
      <button className="btn-primary btn-sm" disabled={pending}>OK</button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </form>
  );
}
