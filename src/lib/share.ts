/**
 * Self-contained share links.
 *
 * The server-side report store is TTL'd and in-memory (an optimization, not a
 * dependency). For a link that outlives the store, the whole report is
 * compressed into the URL *fragment* — which is never sent to the server — so
 * a report can be handed to a colleague and opened later without a round trip.
 *
 * Compression uses the platform's CompressionStream (available in modern
 * browsers and in workerd/Node). When it is unavailable, or the payload is
 * implausibly large for a URL, callers fall back to the server share id.
 */
import type { AnalysisReport, Engine, Scenario } from "@/lib/types";
import { isSupportedDebtMint } from "@/lib/addr";
import { normalizeLadder, orderEngines } from "@/lib/scenario";

const PREFIX = "r1."; // version tag so the format can evolve
const MAX_FRAGMENT_CHARS = 60_000; // conservative ceiling for a shareable URL

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflate(text: string): Promise<Uint8Array> {
  const input = new TextEncoder().encode(text);
  const cs = new CompressionStream("deflate-raw");
  const stream = new Blob([input as BlobPart]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes: Uint8Array): Promise<string> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(ds);
  return await new Response(stream).text();
}

function supported(): boolean {
  return typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";
}

/** Encode a report into a fragment value, or null if too large / unsupported. */
export async function encodeReportFragment(report: AnalysisReport): Promise<string | null> {
  if (!supported()) return null;
  try {
    const payload = PREFIX + bytesToBase64Url(await deflate(JSON.stringify(report)));
    return payload.length <= MAX_FRAGMENT_CHARS ? payload : null;
  } catch {
    return null;
  }
}

/**
 * Scenario ⇄ query-string sync. A configured-but-un-run scenario belongs in
 * the URL: it makes the settings shareable and survivable across a refresh.
 * Compact kebab keys keep the URL legible.
 */
export function scenarioToSearchParams(s: Scenario): URLSearchParams {
  const p = new URLSearchParams();
  p.set("exposure", String(s.exposureUsd));
  p.set("constraint", String(s.impactConstraintPct));
  p.set("slippage", String(s.slippageBps));
  p.set("debt", s.debtMint);
  p.set("ladder", s.ladderUsd.join(","));
  p.set("lanes", s.engines.join(","));
  return p;
}

const SCENARIO_KEYS = ["exposure", "constraint", "slippage", "debt", "ladder", "lanes"];
const MAX_USD = 1_000_000_000;

/**
 * The scenario a URL carries, every value held to what the form can show
 * and the server will accept (an address is hand-edited, or older than the
 * current rules): a value that isn't is replaced by the base's, so a link
 * can never set up a run that is refused when it starts.
 */
export function parseScenarioParams(params: URLSearchParams, base: Scenario): Scenario | null {
  // Only override when the URL actually carries scenario params.
  if (!SCENARIO_KEYS.some((k) => params.has(k))) return null;
  const num = (key: string, fallback: number, min: number, max: number): number => {
    const raw = params.get(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  const ladderRaw = params.get("ladder");
  const ladder = ladderRaw
    ? normalizeLadder(
        ladderRaw
          .split(",")
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isFinite(n) && n > 0 && n <= MAX_USD),
      )
    : base.ladderUsd;
  const lanesRaw = params.get("lanes");
  const lanes = lanesRaw
    ? orderEngines(
        lanesRaw.split(",").filter((e): e is Engine => e === "onchain-dex" || e === "aggregated-rfq"),
      )
    : base.engines;
  // `debt` is trusted only when it names an asset the scenario form can
  // display; otherwise the form's select would show a different asset than the
  // scenario executed against (and an unsupported mint fails schema validation).
  const debtRaw = params.get("debt");
  const debtMint = debtRaw && isSupportedDebtMint(debtRaw) && debtRaw !== base.collateralMint ? debtRaw : base.debtMint;
  return {
    ...base,
    // whole dollars, as the question's sentence shows and edits it
    exposureUsd: Math.round(num("exposure", base.exposureUsd, 1, MAX_USD)),
    impactConstraintPct: num("constraint", base.impactConstraintPct, 0.05, 100),
    slippageBps: Math.round(num("slippage", base.slippageBps, 1, 1000)),
    debtMint,
    ladderUsd: ladder.length > 0 && ladder.length <= 12 ? ladder : base.ladderUsd,
    engines: lanes.length > 0 ? lanes : base.engines,
  };
}

/** Decode a fragment value back into a report, or null if malformed. */
export async function decodeReportFragment(fragment: string): Promise<AnalysisReport | null> {
  if (!supported() || !fragment.startsWith(PREFIX)) return null;
  try {
    const raw: unknown = JSON.parse(await inflate(base64UrlToBytes(fragment.slice(PREFIX.length))));
    // Loaded lazily so the validation schema (and Zod) are not part of the
    // workbench's initial client bundle; they are needed only for share links.
    const { AnalysisReportSchema } = await import("@/lib/schemas");
    const parsed = AnalysisReportSchema.safeParse(raw);
    return parsed.success ? (parsed.data as AnalysisReport) : null;
  } catch {
    return null;
  }
}
