import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SYIT – Cartes SIM",
  description: "Commandez et suivez vos cartes SIM SYIT",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
