"use client";

import { useParams } from "next/navigation";
import { Workbench } from "./workbench";

/** The only component that reads URL data — Suspense-wrapped upstream. */
export function WorkbenchConnector() {
  const { mint } = useParams<{ mint: string }>();
  return <Workbench mint={mint} />;
}
