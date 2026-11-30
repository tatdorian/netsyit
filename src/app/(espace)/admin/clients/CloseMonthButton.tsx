"use client";

import { useState, useTransition } from "react";
import { formatEur } from "@/lib/format";
import type { CloseReport } from "@/lib/services/invoicing";
import { closePreviousMonthAction } from "./actions";

export function CloseMonthButton({ periodName }: { periodName: string }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<CloseReport[] | null>(null);

  return (
    <div className="space-y-3">
      <button
        className="btn-secondary"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Clôturer ${periodName} ? Le surplus sera ajouté et les factures validées dans Tiime.`)) return;
          start(async () => setResult((await closePreviousMonthAction()).reports));
        }}
      >
        {pending ? "Clôture en cours…" : `Clôturer ${periodName}`}
      </button>
      {result && (
        <ul className="space-y-1 text-sm">
          {result.filter((r) => r.status !== "skipped").length === 0 && (
            <li className="text-slate-500">Rien à clôturer.</li>
          )}
          {result
            .filter((r) => r.status !== "skipped")
            .map((r) => (
              <li key={r.clientId} className={r.status === "error" ? "text-red-600" : "text-slate-700"}>
                {r.clientName} :{" "}
                {r.status === "error"
                  ? `erreur — ${r.error}`
                  : `${formatEur(r.totalHtCents ?? 0)} HT (dont surplus ${formatEur(r.overageCents ?? 0)})`}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
