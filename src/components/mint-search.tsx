"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { isValidSolanaAddress } from "@/lib/addr";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";
import { SearchIcon, SoundIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/notice";

/**
 * The entry action: paste a mint, run the preflight. Pasting a valid address
 * is the whole intent, so a paste submits on its own; typing waits for Enter.
 */
export function MintSearch({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  const submit = (raw: string) => {
    const v = raw.trim();
    if (!v) {
      setError("Paste a Solana mint address to run a preflight.");
      return;
    }
    if (!isValidSolanaAddress(v)) {
      setError("That isn’t a valid Solana mint. Addresses are base58, 32–44 characters.");
      return;
    }
    setError(null);
    startTransition(() => router.push(`/analyze/${v}`));
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
      className="w-full"
    >
      <div
        className={cn(
          "flex flex-col gap-2 rounded-lg border bg-sheet p-1.5 transition-[border-color] duration-150 sm:flex-row sm:items-center",
          "has-[input:focus]:border-sea has-[input:focus]:shadow-[0_0_0_3px_color-mix(in_oklab,var(--focus)_28%,transparent)]",
          error ? "border-hazard" : "border-edge hover:border-ink-3",
        )}
      >
        <label htmlFor={id} className="flex min-w-0 flex-1 items-center gap-3 pl-3">
          <SearchIcon size={18} className="text-ink-3" />
          <span className="sr-only">Token mint address</span>
          <input
            id={id}
            name="mint"
            value={value}
            autoFocus={autoFocus}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData("text").trim();
              if (isValidSolanaAddress(pasted)) {
                e.preventDefault();
                setValue(pasted);
                submit(pasted);
              }
            }}
            placeholder="Paste a Solana mint address…"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : hintId}
            className="h-12 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-4"
          />
        </label>
        <button type="submit" disabled={pending} className={buttonClass({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}>
          {pending ? <Spinner className="size-[18px]" label="Opening preflight" /> : <SoundIcon size={18} />}
          Run preflight
        </button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-2.5 text-sm font-medium text-hazard">
          {error}
        </p>
      ) : (
        <p id={hintId} className="mt-2.5 text-sm text-ink-3">
          Read-only. No wallet, no sign-in — quotes are requested, never executed.
        </p>
      )}
    </form>
  );
}
