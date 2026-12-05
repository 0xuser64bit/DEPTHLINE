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
import type { AnalysisReport } from "@/lib/types";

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

/** Decode a fragment value back into a report, or null if malformed. */
export async function decodeReportFragment(fragment: string): Promise<AnalysisReport | null> {
  if (!supported() || !fragment.startsWith(PREFIX)) return null;
  try {
    const report = JSON.parse(await inflate(base64UrlToBytes(fragment.slice(PREFIX.length)))) as AnalysisReport;
    if (report && report.version === "1" && report.capacity && report.scenario) return report;
    return null;
  } catch {
    return null;
  }
}
