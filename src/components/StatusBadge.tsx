import type { SimStatus } from "@prisma/client";

const STYLES: Record<SimStatus, { label: string; cls: string }> = {
  PENDING: { label: "Activation en cours", cls: "bg-amber-50 text-amber-700 ring-amber-200" },
  ACTIVE: { label: "Active", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  SUSPENDED: { label: "Suspendue", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
  TERMINATION_SCHEDULED: { label: "Résiliation programmée", cls: "bg-orange-50 text-orange-700 ring-orange-200" },
  TERMINATED: { label: "Résiliée", cls: "bg-red-50 text-red-700 ring-red-200" },
  CANCELLED: { label: "Commande annulée", cls: "bg-slate-100 text-slate-500 ring-slate-200" },
};

export function StatusBadge({ status }: { status: SimStatus }) {
  const s = STYLES[status];
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${s.cls}`}>
      {s.label}
    </span>
  );
}
