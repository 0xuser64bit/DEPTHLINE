import Link from "next/link";
import { Workbench } from "@/components/workbench/workbench";

/**
 * The mint arrives as a server-resolved prop — no client connector, no
 * Suspense fallback flash (previously useParams forced a static shell +
 * spinner swap on every navigation).
 */
export default async function AnalyzePage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-14">
      <header className="flex items-center justify-between py-5">
        <Link href="/" className="font-display text-xl tracking-tight text-paper">
          DEPTH<span className="text-amber">LINE</span>
        </Link>
        <span className="text-[10px] tracking-[0.14em] text-paper-mute uppercase">
          collateral preflight · read-only
        </span>
      </header>
      <Workbench mint={mint} />
    </div>
  );
}
