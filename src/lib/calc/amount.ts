/**
 * Integer-safe token amount arithmetic (docs/CALCULATIONS.md §0–§1).
 * Raw amounts are bigint. USD→raw conversion is done via decimal *strings*,
 * never float multiplication, so no precision is lost at 9-decimal tokens.
 */

export function humanAmount(raw: bigint, decimals: number): number {
  if (decimals === 0) return Number(raw);
  const s = raw.toString().padStart(decimals + 1, "0");
  const intPart = s.slice(0, -decimals) || "0";
  const frac = s.slice(-decimals);
  // Number() at 15 significant digits is display-safe; raw math never uses floats.
  return Number(`${intPart}.${frac}`);
}

/**
 * Convert a decimal USD string/number to a raw bigint amount.
 * Numbers are first quantized to ≤12 significant digits (bounds float noise,
 * e.g. 1000000.01 → "1000000.01", never "1000000.010000000009"), then decimal
 * string math sizes the raw integer with round-to-nearest at the final unit.
 */
export function rawAmount(sizeUsd: number | string, decimals: number): bigint {
  const str = typeof sizeUsd === "number" ? quantizeNumber(sizeUsd) : sizeUsd.trim();
  if (!/^\d*(\.\d*)?$/.test(str)) throw new Error(`not a decimal amount: ${str}`);
  if (str.startsWith("-")) throw new Error("negative amounts unsupported");
  const [rawInt, rawFrac = ""] = str.replace(/^\./, "0.").split(".");
  const intPart = rawInt.replace(/^0+(?=\d)/, "") || "0";
  const fracPart = rawFrac;

  // exactly `decimals` value digits + 1 rounding digit from the fraction
  const need = decimals + 1;
  const frac = fracPart.padEnd(need, "0").slice(0, need);
  const digits = intPart + frac;
  const keep = digits.slice(0, digits.length - 1);
  const roundUp = digits[digits.length - 1] >= "5";
  let value = BigInt(keep.length ? keep : "0");
  if (roundUp) value += 1n;
  return value;
}

/** Number → decimal string, ≤12 significant digits, no exponent notation. */
function quantizeNumber(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n >= 1e15) throw new Error(`unsupported number: ${n}`);
  if (n === 0) return "0";
  if (Number.isInteger(n)) return n.toFixed(0);
  const mag = Math.floor(Math.log10(n));
  const fracDigits = Math.min(15, Math.max(0, 11 - mag));
  return n
    .toFixed(fracDigits)
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}

/** Locale number with magnitude-scaled precision. Unit-agnostic. */
export function formatNumber(n: number | null | undefined, maxFrac = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const frac = abs >= 1000 ? maxFrac : abs >= 1 ? Math.min(4, maxFrac + 2) : Math.min(8, maxFrac + 6);
  return n.toLocaleString("en-US", { maximumFractionDigits: frac, minimumFractionDigits: 0 });
}

/** USD amount with its symbol. Prose and unlabeled cells must carry it. */
export function formatUsd(n: number | null | undefined, maxFrac = 2): string {
  const body = formatNumber(n, maxFrac);
  return body === "—" ? body : `$${body}`;
}

export function formatPct(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = n.toLocaleString("en-US", { maximumFractionDigits: digits });
  return `${s}%`;
}

/** Percent at a fixed number of places, for columns that must align: "1.00%", "−0.04%". */
export function formatPctFixed(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${n < 0 && s !== (0).toFixed(digits) ? "−" : ""}${s}%`;
}

/** USD to the cent, sign before the symbol: "$1,363.17", "−$0.18". For money shown beside a sale. */
export function formatCents(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "−" : ""}$${s}`;
}

/** A token's unit price, with precision following magnitude: $0.0000017, $0.2029, $1,234.50. */
export function formatPrice(n: number): string {
  if (!Number.isFinite(n)) return "—";
  if (n >= 1000) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  return `$${n.toLocaleString("en-US", { maximumSignificantDigits: 4 })}`;
}
