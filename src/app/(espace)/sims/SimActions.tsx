"use client";

import type { SimStatus } from "@prisma/client";
import { useState, useTransition } from "react";
import { cancelTerminationAction, reactivateSimAction, suspendSimAction, terminateSimAction } from "./actions";

export function SimActions({
  simId,
  status,
  name,
  terminationLabel,
}: {
  simId: string;
  status: SimStatus;
  name: string;
  /** Date d'effet d'une résiliation demandée aujourd'hui, ex. « 1 déc. 2026 » */
  terminationLabel: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function act(fn: (id: string) => Promise<{ error?: string }>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setError(null);
    start(async () => {
      const res = await fn(simId);
      if (res.error) setError(res.error);
    });
  }

  if (status === "TERMINATED" || status === "CANCELLED" || status === "PENDING") {
    return <span className="block text-right text-xs text-slate-400">—</span>;
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-1">
        {status === "ACTIVE" && (
          <button
            className="btn-secondary btn-sm"
            disabled={pending}
            onClick={() => act(suspendSimAction, `Suspendre la carte « ${name} » ? Elle ne pourra plus ni consommer de data ni appeler.`)}
          >
            Suspendre
          </button>
        )}
        {status === "SUSPENDED" && (
          <button className="btn-secondary btn-sm" disabled={pending} onClick={() => act(reactivateSimAction)}>
            Réactiver
          </button>
        )}
        {status === "TERMINATION_SCHEDULED" ? (
          <button className="btn-secondary btn-sm" disabled={pending} onClick={() => act(cancelTerminationAction)}>
            Annuler la résiliation
          </button>
        ) : (
          <button
            className="btn-danger btn-sm"
            disabled={pending}
            onClick={() =>
              act(
                terminateSimAction,
                `Résilier la carte « ${name} » ?\nLa résiliation prendra effet le ${terminationLabel}. Le mois en cours reste dû, la carte ne sera plus facturée ensuite.`,
              )
            }
          >
            Résilier
          </button>
        )}
      </div>
      {error && <span className="max-w-56 text-right text-xs text-red-600">{error}</span>}
    </div>
  );
}
