import { formatNumber } from "@/lib/format";

/** Jauge du pot de data mutualisé : consommé vs inclus. */
export function PoolGauge({ usedGb, includedGb }: { usedGb: number; includedGb: number }) {
  const over = usedGb > includedGb;
  const scale = Math.max(usedGb, includedGb, 0.001);
  const includedPct = (includedGb / scale) * 100;
  const usedPct = (Math.min(usedGb, includedGb) / scale) * 100;
  const overPct = over ? ((usedGb - includedGb) / scale) * 100 : 0;

  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">
          {formatNumber(usedGb)} Go <span className="font-normal text-slate-500">sur {formatNumber(includedGb)} Go inclus</span>
        </span>
        {over ? (
          <span className="font-medium text-red-600">+{formatNumber(usedGb - includedGb)} Go de surplus</span>
        ) : (
          <span className="text-slate-500">{formatNumber(includedGb - usedGb)} Go restants</span>
        )}
      </div>
      <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-slate-100">
        <div className="absolute inset-y-0 left-0 bg-brand-500" style={{ width: `${usedPct}%` }} />
        {over && (
          <div
            className="absolute inset-y-0 bg-red-500"
            style={{ left: `${includedPct}%`, width: `${overPct}%` }}
          />
        )}
        {over && <div className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${includedPct}%` }} />}
      </div>
    </div>
  );
}
