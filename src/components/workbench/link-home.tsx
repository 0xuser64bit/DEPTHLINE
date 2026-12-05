"use client";

import Link from "next/link";

export function LinkHome() {
  return (
    <Link href="/" className="font-display text-xl tracking-tight text-paper">
      DEPTH<span className="text-amber">LINE</span>
    </Link>
  );
}
