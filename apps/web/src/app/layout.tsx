import type { Metadata } from "next";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "RobRun Clan Kit — Tactical HQ",
  description: "Closed self-hosted Clan Headquarters & Discord Bot for ROB RUN",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="dark">
      <body className="min-h-screen bg-hq-bg text-slate-200 antialiased">{children}</body>
    </html>
  );
}
