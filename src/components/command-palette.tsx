"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { isValidSolanaAddress } from "@/lib/addr";
import { recentsServerSnapshot, recentsSnapshot, subscribeRecents } from "@/lib/recents";

/**
 * CommandPalette — a keyboard-first jump surface (⌘K / Ctrl-K).
 * The workflow is repetitive: paste a mint, run the preflight, then do it
 * again fifty times in a session. A palette keeps a curator's hands on the
 * keyboard. It does not replace the on-page search — they share the router.
 */
export function CommandPalette({ samples }: { samples: { mint: string; symbol: string; note: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  // Reactive: a preflight visited in this tab appears on the next open
  // without a remount (and cross-tab storage events update it live).
  const recentEntries = useSyncExternalStore(subscribeRecents, recentsSnapshot, recentsServerSnapshot);

  const commands = useMemo(() => {
    const recents = recentEntries.map((r) => ({
      kind: "recent" as const,
      mint: r.mint,
      label: r.symbol ?? `${r.mint.slice(0, 4)}…${r.mint.slice(-4)}`,
      hint: r.name ?? "recent",
    }));
    const preset = samples.map((s) => ({
      kind: "sample" as const,
      mint: s.mint,
      label: s.symbol,
      hint: s.note,
    }));
    const seen = new Set<string>();
    return [...recents, ...preset].filter((c) => (seen.has(c.mint) ? false : (seen.add(c.mint), true)));
  }, [samples, recentEntries]);

  const lower = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!lower) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(lower) ||
        c.hint.toLowerCase().includes(lower) ||
        c.mint.toLowerCase().includes(lower),
    );
  }, [commands, lower]);

  const runnableMint = isValidSolanaAddress(query.trim()) ? query.trim() : null;
  const items = useMemo(() => {
    const base = filtered.map((c) => ({ key: c.mint, label: c.label, hint: c.hint, mint: c.mint }));
    if (runnableMint && !base.some((b) => b.mint === runnableMint)) {
      base.unshift({
        key: runnableMint,
        label: "Run preflight",
        hint: `${runnableMint.slice(0, 6)}…${runnableMint.slice(-6)}`,
        mint: runnableMint,
      });
    }
    return base;
  }, [filtered, runnableMint]);
  // Clamp: a reactive recents update can shrink the list under the cursor.
  const activeIndex = items.length ? Math.min(active, items.length - 1) : -1;
  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  const go = useCallback(
    (mint: string) => {
      close();
      router.push(`/analyze/${mint}`);
    },
    [close, router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  // Focus lifecycle: move focus into the palette on open, trap Tab inside it
  // (aria-modal declares the background inert, so keyboard focus must not
  // escape), and restore focus to the trigger on close.
  const restoreRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    // The dialog owns the viewport while open; background scrolling behind
    // a modal is a common source of disorientation on touch.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    restoreRef.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const dialog = dialogRef.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !dialog) return;
      const focusables = dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const activeEl = document.activeElement;
      if (e.shiftKey && activeEl === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && activeEl === last) {
        e.preventDefault();
        first.focus();
      }
    };
    dialog?.addEventListener("keydown", onKeyDown);
    return () => {
      dialog?.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      restoreRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-canvas/75 px-4 pt-[12vh] backdrop-blur-[2px]"
      onClick={close}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="ticked relative w-full max-w-lg border border-rule-strong bg-panel"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-rule px-4">
          <span aria-hidden="true" className="label text-signal">
            ▸
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter" && activeItem) {
                go(activeItem.mint);
              }
            }}
            placeholder="Paste a mint to run a preflight…"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            className="num h-12 flex-1 bg-transparent text-[14px] text-ink placeholder:text-ink-faint"
            aria-label="Search mints and recent preflights"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-autocomplete="list"
            aria-activedescendant={activeItem ? `command-option-${activeIndex}` : undefined}
          />
          <kbd className="label border border-rule-strong px-1.5 py-0.5 text-[9px] text-ink-faint">esc</kbd>
        </div>
        <ul id="command-list" role="listbox" aria-label="Preflights" className="scroll-thin max-h-80 overflow-y-auto py-1">
          {items.length === 0 ? (
            <li className="px-4 py-6 text-center text-[12px] text-ink-mute">No matches — paste a full mint address to run it.</li>
          ) : (
            items.map((it, i) => (
              <li
                key={it.key}
                id={`command-option-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(it.mint)}
                className={`flex cursor-pointer items-center justify-between gap-3 border-l-2 px-4 py-2.5 text-left transition-colors duration-150 ${
                  i === activeIndex ? "border-l-signal bg-panel-3" : "border-l-transparent"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className={`size-1.5 shrink-0 ${i === activeIndex ? "bg-signal" : "bg-rule-bright"}`} />
                  <span className="num truncate text-[12.5px] text-ink">{it.label}</span>
                </span>
                <span className="num truncate text-[10.5px] text-ink-mute">{it.hint}</span>
              </li>
            ))
          )}
        </ul>
        <div className="flex items-center justify-between border-t border-rule px-4 py-2">
          <span className="label">↑↓ navigate · ↵ run preflight</span>
          <span className="label">⌘K to toggle</span>
        </div>
      </div>
    </div>
  );
}
