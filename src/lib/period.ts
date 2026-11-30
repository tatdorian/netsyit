/** Une période de facturation est un mois calendaire, au format "YYYY-MM". */
export type Period = string;

export function periodOf(date: Date): Period {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function currentPeriod(): Period {
  return periodOf(new Date());
}

export function parsePeriod(period: Period): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) throw new Error(`Période invalide : ${period}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new Error(`Période invalide : ${period}`);
  return { year, month };
}

export function periodStart(period: Period): Date {
  const { year, month } = parsePeriod(period);
  return new Date(year, month - 1, 1, 0, 0, 0, 0);
}

/** Premier instant du mois suivant (borne exclusive). */
export function periodEnd(period: Period): Date {
  const { year, month } = parsePeriod(period);
  return new Date(year, month, 1, 0, 0, 0, 0);
}

export function nextPeriod(period: Period): Period {
  return periodOf(periodEnd(period));
}

export function previousPeriod(period: Period): Period {
  const start = periodStart(period);
  return periodOf(new Date(start.getFullYear(), start.getMonth() - 1, 1));
}

export function periodLabel(period: Period): string {
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
    periodStart(period),
  );
}

/** Part du mois écoulée (1 pour un mois passé). */
export function elapsedFraction(period: Period, now = new Date()): number {
  const start = periodStart(period).getTime();
  const end = periodEnd(period).getTime();
  if (now.getTime() >= end) return 1;
  if (now.getTime() <= start) return 0;
  return (now.getTime() - start) / (end - start);
}
