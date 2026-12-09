import { SiteHeader } from "@/components/shell/site-header";
import { AssetSkeleton } from "@/components/workbench/asset-skeleton";

/**
 * Streamed shell while the server resolves the route. It is the same skeleton
 * the workbench shows while it verifies the mint, so the hand-off from route
 * loading to client verification never swaps one placeholder for another.
 */
export default function Loading() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <AssetSkeleton />
    </div>
  );
}
