import type { Metadata } from "next";
import { Workbench } from "@/components/workbench/workbench";
import { SiteHeader, CONTAINER } from "@/components/shell/site-header";
import { SiteFooter } from "@/components/shell/site-footer";
import { isValidSolanaAddress } from "@/lib/addr";

/**
 * The mint arrives as a server-resolved prop — no client connector, no
 * Suspense fallback flash on every navigation.
 */
export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  const short = isValidSolanaAddress(mint) ? `${mint.slice(0, 4)}…${mint.slice(-4)}` : "asset";
  const title = `Preflight ${short} — Depthline`;
  const description = `Live liquidation capacity for ${short}: executable quotes at your size, bounded by what was actually tested.`;
  return {
    title,
    description,
    // Per-user analysis is not a public document; share links are explicit.
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "article", siteName: "Depthline" },
    twitter: { card: "summary", title, description },
  };
}

export default async function AnalyzePage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <div className={`${CONTAINER} flex flex-1 flex-col pt-6 pb-14`}>
        <Workbench mint={mint} />
      </div>
      <SiteFooter />
    </div>
  );
}
