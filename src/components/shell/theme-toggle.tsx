"use client";

import { useSyncExternalStore } from "react";
import { applyThemePref, readThemePref, subscribeThemePref, type ThemePref } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { MoonIcon, SunIcon, SystemIcon } from "@/components/ui/icons";

const NEXT: Record<ThemePref, ThemePref> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<ThemePref, string> = {
  system: "Theme follows your system",
  light: "Day chart (light)",
  dark: "Night chart (dark)",
};

/**
 * Day chart → night chart → follow the system. One button, three states; the
 * label always says what is active and what a click will do.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const pref = useSyncExternalStore(subscribeThemePref, readThemePref, () => "system" as ThemePref);
  const next = NEXT[pref];
  const Icon = pref === "light" ? SunIcon : pref === "dark" ? MoonIcon : SystemIcon;
  return (
    <Button
      variant="ghost"
      size="md"
      iconOnly
      className={className}
      onClick={() => applyThemePref(next)}
      aria-label={`${LABEL[pref]}. Switch to ${LABEL[next].toLowerCase()}.`}
      title={`${LABEL[pref]} — click for ${LABEL[next].toLowerCase()}`}
    >
      <Icon size={18} />
    </Button>
  );
}
