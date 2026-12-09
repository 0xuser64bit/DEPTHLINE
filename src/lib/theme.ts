/**
 * Theme — day chart / night chart / follow the system.
 *
 * The stored value is the reader's preference; the resolved theme is written
 * to <html data-theme> before first paint by THEME_SCRIPT (see the Next.js
 * guide "Preventing flash before hydration"). The toggle and the script share
 * these constants so they can never disagree about the key or the values.
 */
export type ThemePref = "system" | "light" | "dark";

export const THEME_KEY = "depthline.theme";

export const THEME_SCRIPT = `(function(){try{var d=document.documentElement,k=${JSON.stringify(
  THEME_KEY,
)},m=window.matchMedia("(prefers-color-scheme: dark)");function p(){var v=null;try{v=localStorage.getItem(k)}catch(e){}return v==="light"||v==="dark"?v:"system"}function a(){var v=p();d.setAttribute("data-theme",v==="system"?(m.matches?"dark":"light"):v);d.setAttribute("data-theme-pref",v)}a();m.addEventListener("change",a)}catch(e){}})()`;

export function readThemePref(): ThemePref {
  if (typeof document === "undefined") return "system";
  const v = document.documentElement.getAttribute("data-theme-pref");
  return v === "light" || v === "dark" ? v : "system";
}

export function applyThemePref(pref: ThemePref) {
  const root = document.documentElement;
  try {
    if (pref === "system") window.localStorage.removeItem(THEME_KEY);
    else window.localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* storage unavailable — the choice still applies for this page */
  }
  const dark = pref === "dark" || (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.setAttribute("data-theme", dark ? "dark" : "light");
  root.setAttribute("data-theme-pref", pref);
}

/** Subscribe to preference changes (this tab's toggle or the OS setting). */
export function subscribeThemePref(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme-pref", "data-theme"] });
  return () => observer.disconnect();
}
