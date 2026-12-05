import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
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

const TITLE = "DEPTHLINE — collateral preflight for Solana lending markets";
const DESCRIPTION =
  "Before a token becomes collateral: executable liquidation capacity, live-quoted, evidence-backed. A collateral admission instrument for Solana lending market curators.";

export const viewport: Viewport = {
  themeColor: "#080a0c",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    siteName: "DEPTHLINE",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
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
