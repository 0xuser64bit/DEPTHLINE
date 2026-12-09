"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { isValidSolanaAddress } from "@/lib/addr";
import { recentsServerSnapshot, recentsSnapshot, subscribeRecents } from "@/lib/recents";
import { SAMPLES } from "@/lib/samples";
import { applyThemePref, readThemePref } from "@/lib/theme";
import { cn } from "@/lib/cn";
import { Kbd } from "@/components/ui/notice";
import { ChevronRightIcon, ClockIcon, CloseIcon, SearchIcon, SoundIcon } from "@/components/ui/icons";

type Item =
  | { kind: "run"; id: string; mint: string; label: string; hint: string }
  | { kind: "recent" | "example"; id: string; mint: string; label: string; hint: string }
  | { kind: "nav"; id: string; href: string; label: string; hint: string }
  | { kind: "theme"; id: string; label: string; hint: string };

const OPEN_EVENT = "depthline:search";

/** Open the search palette from anywhere (e.g. an empty-state button). */
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

/**
 * SearchCommand — the header's search trigger and the palette it opens.
 *
 * A curator screens many assets in a session: paste, run, compare, repeat.
 * ⌘K (Ctrl-K) opens the palette from any page; pasting a valid mint offers
 * the run immediately. Recents are remembered locally and update live.
 */
export function SearchCommand({ className }: { className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const recents = useSyncExternalStore(subscribeRecents, recentsSnapshot, recentsServerSnapshot);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  // ⌘K / Ctrl-K toggles from anywhere; "/" opens when no field has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      const target = e.target as HTMLElement | null;
      const typing =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  const q = query.trim();
  const lower = q.toLowerCase();

  const groups = useMemo(() => {
    const out: { heading: string; items: Item[] }[] = [];
    if (isValidSolanaAddress(q)) {
      out.push({
        heading: "Run",
        items: [{ kind: "run", id: `run-${q}`, mint: q, label: "Run a preflight on this mint", hint: `${q.slice(0, 6)}…${q.slice(-6)}` }],
      });
    }
    const match = (s: string) => !lower || s.toLowerCase().includes(lower);
    const seen = new Set<string>();
    const recentItems: Item[] = recents
      .filter((r) => match(`${r.symbol ?? ""} ${r.name ?? ""} ${r.mint}`))
      .map((r) => {
        seen.add(r.mint);
        return {
          kind: "recent" as const,
          id: `recent-${r.mint}`,
          mint: r.mint,
          label: r.symbol ?? `${r.mint.slice(0, 4)}…${r.mint.slice(-4)}`,
          hint: r.name ?? `${r.mint.slice(0, 6)}…${r.mint.slice(-6)}`,
        };
      });
    if (recentItems.length) out.push({ heading: "Recent", items: recentItems });
    const examples: Item[] = SAMPLES.filter((s) => !seen.has(s.mint) && match(`${s.symbol} ${s.note} ${s.mint}`)).map((s) => ({
      kind: "example" as const,
      id: `example-${s.mint}`,
      mint: s.mint,
      label: s.symbol,
      hint: s.note,
    }));
    if (examples.length) out.push({ heading: "Examples", items: examples });
    const nav: Item[] = [
      { kind: "nav" as const, id: "nav-method", href: "/method", label: "Method reference", hint: "Every formula and failure rule" },
      { kind: "nav" as const, id: "nav-home", href: "/", label: "Home", hint: "Start a new preflight" },
      { kind: "theme" as const, id: "theme", label: "Switch day / night chart", hint: "Theme" },
    ].filter((i) => match(`${i.label} ${i.hint}`));
    if (nav.length && !isValidSolanaAddress(q)) out.push({ heading: "Go to", items: nav });
    return out;
  }, [q, lower, recents]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const activeIndex = flat.length ? Math.min(active, flat.length - 1) : -1;
  const activeItem = activeIndex >= 0 ? flat[activeIndex] : null;

  const choose = useCallback(
    (item: Item) => {
      close();
      if (item.kind === "nav") router.push(item.href);
      else if (item.kind === "theme") {
        const pref = readThemePref();
        const dark = document.documentElement.getAttribute("data-theme") === "dark";
        applyThemePref(pref === "system" ? (dark ? "light" : "dark") : pref === "dark" ? "light" : "dark");
      } else router.push(`/analyze/${item.mint}`);
    },
    [close, router],
  );

  // Focus lifecycle: focus in on open, trap Tab, lock background scroll,
  // restore focus to the trigger on close.
  const restoreRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    restoreRef.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const dialog = dialogRef.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== "Tab" || !dialog) return;
      const focusables = dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])');
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    dialog?.addEventListener("keydown", onKeyDown);
    return () => {
      dialog?.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      restoreRef.current?.focus?.();
    };
  }, [open, close]);

  // Keep the active option in view while arrowing through a long list.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    document.getElementById(`${listId}-opt-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, listId]);

  let optionIndex = -1;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        className={cn(
          "group flex h-10 w-10 items-center justify-center gap-2.5 rounded-md border border-line-2 bg-sheet text-sm text-ink-3",
          "sm:w-auto sm:min-w-64 sm:justify-start sm:pr-2 sm:pl-3",
          "transition-[border-color,color] duration-150 hover:border-ink-4 hover:text-ink-2",
          className,
        )}
      >
        <SearchIcon size={16} className="text-ink-3 group-hover:text-ink-2" />
        <span className="hidden min-w-0 flex-1 text-left sm:inline">Search or paste a mint…</span>
        <span className="sr-only sm:hidden">Search or paste a mint</span>
        <span className="ml-auto hidden items-center gap-0.5 sm:flex" aria-hidden="true">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center overscroll-contain bg-ink/25 px-3 pt-[10vh] sm:px-4 night:bg-black/55"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
          role="presentation"
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Search preflights"
            className="rise w-full max-w-xl overflow-hidden rounded-xl border border-line bg-sheet shadow-overlay"
          >
            <div className="flex items-center gap-3 border-b border-line px-4">
              <SearchIcon size={18} className="text-ink-3" />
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
                    setActive((a) => Math.min(a + 1, flat.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActive((a) => Math.max(a - 1, 0));
                  } else if (e.key === "Enter" && activeItem) {
                    e.preventDefault();
                    choose(activeItem);
                  }
                }}
                placeholder="Paste a mint or search tokens…"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
                className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-4"
                aria-label="Paste a mint, or search recent and example tokens"
                role="combobox"
                aria-expanded="true"
                aria-controls={listId}
                aria-autocomplete="list"
                aria-activedescendant={activeItem ? `${listId}-opt-${activeIndex}` : undefined}
              />
              <button
                type="button"
                onClick={close}
                className="-mr-1.5 flex size-8 items-center justify-center rounded-sm text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
                aria-label="Close search"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            <div id={listId} role="listbox" aria-label="Results" className="scroll-thin max-h-[min(26rem,60vh)] overflow-y-auto p-2">
              {flat.length === 0 ? (
                <div className="px-3 py-10 text-center">
                  <p className="text-sm font-medium text-ink">No matches</p>
                  <p className="mt-1 text-sm text-ink-3">Paste a full mint address (base58, 32–44 characters) to run it.</p>
                </div>
              ) : (
                groups.map((g) => (
                  <div key={g.heading} role="group" aria-label={g.heading} className="pb-1">
                    <div className="px-3 pt-2 pb-1.5 text-xs font-medium text-ink-3">{g.heading}</div>
                    {g.items.map((it) => {
                      optionIndex += 1;
                      const i = optionIndex;
                      const selected = i === activeIndex;
                      return (
                        <div
                          key={it.id}
                          id={`${listId}-opt-${i}`}
                          role="option"
                          aria-selected={selected}
                          onMouseMove={() => setActive(i)}
                          onClick={() => choose(it)}
                          className={cn(
                            "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2.5",
                            selected ? "bg-sea-wash" : "",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-sm",
                              it.kind === "run" ? "bg-sea text-on-sea" : "bg-ink/[0.06] text-ink-3",
                            )}
                          >
                            {it.kind === "run" ? (
                              <SoundIcon size={15} />
                            ) : it.kind === "recent" ? (
                              <ClockIcon size={15} />
                            ) : it.kind === "example" ? (
                              <span className="text-xs font-semibold text-ink-2">
                                {it.label.replace(/^\$/, "").slice(0, 1).toUpperCase()}
                              </span>
                            ) : (
                              <ChevronRightIcon size={15} />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate text-sm font-medium", selected ? "text-sea-ink" : "text-ink")}>
                              {it.label}
                            </span>
                          </span>
                          <span className="truncate text-xs text-ink-3">{it.hint}</span>
                        </div>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="hidden items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-ink-3 sm:flex">
              <span className="flex items-center gap-1.5">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd> to move
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>↵</Kbd> to open
              </span>
              <span className="flex items-center gap-1.5">
                <Kbd>esc</Kbd> to close
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
