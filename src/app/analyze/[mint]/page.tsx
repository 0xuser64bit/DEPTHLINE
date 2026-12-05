import { Suspense } from "react";
import { WorkbenchConnector } from "@/components/workbench/workbench-connector";
import { LinkHome } from "@/components/workbench/link-home";
import { WorkbenchFallback } from "@/components/workbench/workbench-fallback";

export default function AnalyzePage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-14">
      <header className="flex items-center justify-between py-5">
        <LinkHome />
        <span className="text-[10px] tracking-[0.14em] text-paper-mute uppercase">
          collateral preflight · read-only
        </span>
      </header>
      <Suspense fallback={<WorkbenchFallback />}>
        <WorkbenchConnector />
      </Suspense>
    </div>
  );
}
