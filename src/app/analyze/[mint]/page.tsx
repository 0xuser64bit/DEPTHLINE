import type { Metadata } from "next";
import Link from "next/link";
import { Workbench } from "@/components/workbench/workbench";
import { Brand } from "@/components/brand";
import { CommandPalette } from "@/components/command-palette";
import { SAMPLES } from "@/lib/samples";
import { isValidSolanaAddress } from "@/lib/addr";

/**
 * The mint arrives as a server-resolved prop — no client connector, no
 * Suspense fallback flash on every navigation.
 */
export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const short = isValidSolanaAddress(mint) ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : "asset";
  const title = `Preflight · ${short} — DEPTHLINE`;
  const description = `Live liquidation capacity for ${short} — executable quotes at your size, bounded by what's actually tested.`;
  return {
    title,
    description,
    // Per-user analysis is not a public document; share links are explicit.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "article", siteName: "DEPTHLINE" },
    twitter: { card: "summary", title, description },
  };
}

export default async function AnalyzePage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 sm:px-8">
      <header className="flex items-center justify-between border-b border-rule py-4">
        <Brand />
        <div className="flex items-center gap-4">
          <span className="label hidden sm:inline">collateral preflight</span>
          <Link href="/" className="label hover:text-ink">
            new search
          </Link>
        </div>
      </header>
      <CommandPalette samples={[...SAMPLES]} />
      <div className="pt-6 pb-14">
        <Workbench mint={mint} />
      </div>
    </div>
  );
}
