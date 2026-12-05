"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button, Input } from "@/components/ui/controls";
import { isValidSolanaAddress } from "@/lib/addr";

export function MintSearch({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const errorId = useId().replace(/:/g, "");

  const submit = (mint: string) => {
    const v = mint.trim();
    if (!isValidSolanaAddress(v)) {
      setError("not a valid Solana address — paste a base58 mint (32–44 chars)");
      return;
    }
    router.push(`/analyze/${v}`);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
      className="w-full"
    >
      <div className={compact ? "flex gap-2" : "flex flex-col gap-3 sm:flex-row"}>
        <Input
          aria-label="Token mint address"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          placeholder="Paste a Solana token mint — e.g. JUPyiwr…DvCN"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          spellCheck={false}
          className={compact ? "" : "h-11 text-[15px]"}
        />
        <Button size={compact ? "md" : "lg"} className={compact ? "" : "sm:w-44"} type="submit">
          Run preflight
        </Button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-2 text-xs text-fail">
          {error}
        </p>
      ) : null}
    </form>
  );
}
