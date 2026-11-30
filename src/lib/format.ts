const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const dec = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export function formatEur(cents: number): string {
  return eur.format(cents / 100);
}

export function formatNumber(n: number, maxDecimals = 2): string {
  return maxDecimals === 2
    ? dec.format(n)
    : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: maxDecimals }).format(n);
}

export function formatData(mb: number): string {
  if (mb < 1024) return `${formatNumber(mb, 0)} Mo`;
  return `${formatNumber(mb / 1024)} Go`;
}

export function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(d);
}
