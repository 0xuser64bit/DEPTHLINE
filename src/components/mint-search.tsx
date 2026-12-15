"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState, useTransition } from "react";
import { isValidSolanaAddress } from "@/lib/addr";
import { formatPrice } from "@/lib/calc/amount";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";
import { SearchIcon, SoundIcon } from "@/components/ui/icons";
import { Spinner } from "@/components/ui/notice";
import { useTokenSearch } from "@/components/shell/use-token-search";

const MIN_QUERY = 2;

/**
 * The entry action: paste a mint to run it at once, or type a symbol / name
 * to pick the token from live matches. Pasting a valid address is the whole
 * intent, so a paste submits on its own; typing waits for Enter or a pick.
 */
export function MintSearch({ autoFocus = false }: { autoFocus?: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const [pendingSearch, setPendingSearch] = useState(false);
  const [pendingNav, startTransition] = useTransition();
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const listId = `${id}-list`;

  const trimmed = value.trim();
  const isMint = isValidSolanaAddress(trimmed);
  const { results, status } = useTokenSearch(value);
  const activeIndex = results.length ? Math.min(active, results.length - 1) : -1;
  const navigate = useCallback(
    (mint: string) => startTransition(() => router.push(`/analyze/${mint}`)),
    [router, startTransition],
  );
  // Enter before the lookup answers: show the wait, then navigate to the first
  // match when it lands (or state the outcome below the field).
  const searching = pendingSearch && (status === "idle" || status === "loading");
  const lookupProblem =
    pendingSearch && status === "ready" && results.length === 0
      ? `No Solana token matches “${trimmed}”. Check the spelling, or paste its mint address.`
      : pendingSearch && status === "error"
        ? "Token search is unavailable right now. Paste the token’s mint address to continue."
        : null;
  const message = error ?? lookupProblem;
  const showSuggestions = focused && !message && !pendingSearch && !isMint && trimmed.length >= MIN_QUERY;

  useEffect(() => {
    if (!pendingSearch || status !== "ready" || results.length === 0) return;
    navigate(results[0].address);
  }, [pendingSearch, status, results, navigate]);

  const submit = (raw: string) => {
    const v = raw.trim();
    if (!v) {
      setError("Paste a Solana mint address, or search for a token by name.");
      return;
    }
    if (isValidSolanaAddress(v)) {
      navigate(v);
      return;
    }
    if (results.length > 0) {
      navigate(results[activeIndex >= 0 ? activeIndex : 0].address);
      return;
    }
    if (status === "ready") {
      setPendingSearch(false);
      setError(`No Solana token matches “${v}”. Check the spelling, or paste its mint address.`);
      return;
    }
    if (status === "error") {
      setPendingSearch(false);
      setError("Token search is unavailable right now. Paste the token’s mint address to continue.");
      return;
    }
    if (v.length < MIN_QUERY) {
      setError("That isn’t a valid Solana mint. Paste the mint address, or type at least two characters of a token name.");
      return;
    }
    setError(null);
    setPendingSearch(true);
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
      <div className="relative">
        <div
          className={cn(
            "flex flex-col gap-2 rounded-lg border bg-sheet p-1.5 transition-[border-color] duration-150 sm:flex-row sm:items-center",
            "has-[input:focus]:border-sea has-[input:focus]:shadow-[0_0_0_3px_color-mix(in_oklab,var(--focus)_28%,transparent)]",
            message ? "border-hazard" : "border-edge hover:border-ink-3",
          )}
        >
          <label htmlFor={id} className="flex min-w-0 flex-1 items-center gap-3 pl-3">
            <SearchIcon size={18} className="text-ink-3" />
            <span className="sr-only">Token mint or token name</span>
            <input
              id={id}
              name="mint"
              value={value}
              autoFocus={autoFocus}
              role="combobox"
              aria-expanded={showSuggestions}
              aria-controls={showSuggestions ? listId : undefined}
              aria-autocomplete="list"
              aria-activedescendant={showSuggestions && activeIndex >= 0 ? `${id}-opt-${activeIndex}` : undefined}
              onChange={(e) => {
                setValue(e.target.value);
                setActive(0);
                setPendingSearch(false);
                if (error) setError(null);
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData("text").trim();
                if (isValidSolanaAddress(pasted)) {
                  e.preventDefault();
                  setValue(pasted);
                  setError(null);
                  setPendingSearch(false);
                  navigate(pasted);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && results.length) {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, results.length - 1));
                } else if (e.key === "ArrowUp" && results.length) {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Escape" && (showSuggestions || message)) {
                  e.preventDefault();
                  setError(null);
                  setPendingSearch(false);
                  setFocused(false);
                  e.currentTarget.blur();
                }
              }}
              placeholder="Paste a mint, or search a token by name…"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              aria-invalid={message ? true : undefined}
              aria-describedby={message ? errorId : searching ? undefined : hintId}
              className="h-12 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-4"
            />
          </label>
          <button
            type="submit"
            disabled={pendingNav}
            className={buttonClass({ variant: "primary", size: "lg", className: "w-full sm:w-auto" })}
          >
            {pendingNav ? <Spinner className="size-[18px]" label="Opening preflight" /> : <SoundIcon size={18} />}
            Run preflight
          </button>
        </div>

        {showSuggestions ? (
          <ul
            id={listId}
            role="listbox"
            aria-label="Token matches"
            className="scroll-thin absolute inset-x-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-lg border border-line-2 bg-sheet p-1.5 shadow-overlay"
          >
            {status === "ready" && results.length > 0 ? (
              results.map((t, i) => {
                const selected = i === activeIndex;
                return (
                  <li
                    key={t.address}
                    id={`${id}-opt-${i}`}
                    role="option"
                    aria-selected={selected}
                    onMouseMove={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => navigate(t.address)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 transition-colors duration-150",
                      selected ? "bg-sea-wash" : "",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-ink/[0.06] text-xs font-semibold text-ink-2"
                    >
                      {(t.symbol.replace(/^\$/, "").slice(0, 1) || "?").toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm font-medium", selected ? "text-sea-ink" : "text-ink")}>
                        {t.symbol}
                      </span>
                      <span className="block truncate text-xs text-ink-3">{t.name}</span>
                    </span>
                    {t.usdPrice !== undefined ? (
                      <span className="shrink-0 text-xs text-ink-3 tnum">{formatPrice(t.usdPrice)}</span>
                    ) : null}
                  </li>
                );
              })
            ) : (
              <li role="presentation" className="px-3 py-3 text-sm text-ink-3">
                {status === "error"
                  ? "Token search is unavailable. Paste the mint address to continue."
                  : status === "ready"
                    ? `No tokens match “${trimmed}”.`
                    : "Searching tokens…"}
              </li>
            )}
          </ul>
        ) : null}
      </div>

      {searching ? (
        <p role="status" className="mt-2.5 text-sm text-ink-3">
          Searching for “{trimmed}”…
        </p>
      ) : message ? (
        <p id={errorId} role="alert" className="mt-2.5 text-sm font-medium text-hazard">
          {message}
        </p>
      ) : (
        <p id={hintId} className="mt-2.5 text-sm text-ink-3">
          Read-only. No wallet, no sign-in — quotes are requested, never executed.
        </p>
      )}
    </form>
  );
}
