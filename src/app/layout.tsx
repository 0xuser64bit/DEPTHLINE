import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import { env } from "@/lib/env";
import "./globals.css";

/**
 * Typography: one industrial superfamily, two registers.
 * Voice and headings use Plex Sans; every measured value, label, field name and
 * address uses Plex Mono. The mono is the instrument's hand — it carries the
 * product's identity far more than any display face could.
 */
const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const TITLE = "DEPTHLINE — collateral preflight for Solana lending";
const DESCRIPTION =
  "Paste a mint. Get live-quoted liquidation capacity at your exposure and cost limit — the largest sale that clears, where it breaks, and what stays uncovered.";

export const viewport: Viewport = {
  themeColor: "#080a0c",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  applicationName: "DEPTHLINE",
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    siteName: "DEPTHLINE",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:border focus:border-signal focus:bg-panel focus:px-3 focus:py-2 focus:text-[12px] focus:text-signal"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
