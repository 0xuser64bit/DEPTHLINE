import type { Metadata, Viewport } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import { env } from "@/lib/env";
import { THEME_SCRIPT } from "@/lib/theme";
import "./globals.css";

/**
 * Typography: Archivo carries the whole product across its width axis —
 * expanded for titles, normal for reading, italic for chart annotations.
 * Geist Mono appears only where a string is meant to be copied: mint
 * addresses and formulas.
 */
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  style: ["normal", "italic"],
  variable: "--font-archivo",
  display: "swap",
});

const mono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-geist-mono",
  display: "swap",
});

const TITLE = "Depthline — collateral preflight for Solana lending";
const DESCRIPTION =
  "Search a Solana token by name or paste its mint. Depthline quotes a live sale at every size up to your exposure, finds where the market stops paying, and shows how much stays uncovered.";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f5f6" },
    { media: "(prefers-color-scheme: dark)", color: "#09121b" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  applicationName: "Depthline",
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    type: "website",
    siteName: "Depthline",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${archivo.variable} ${mono.variable}`}
      // The theme script sets data-theme before first paint.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only rounded-md bg-sea px-3 py-2 text-sm font-medium text-on-sea focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70]"
        >
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
