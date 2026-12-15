/**
 * Ladder size list parsing for the scenario form's free-text field.
 * Parsing happens on commit (blur/Enter), never per keystroke — the
 * previous per-keystroke parse reformatted the draft while typing, so
 * entering ", " after a size silently merged the next number into it.
 */
export interface LadderParseResult {
  sizes: number[] | null;
  error: string | null;
}

const MAX_SIZES = 12;
const MAX_SIZE_USD = 1_000_000_000;

export function parseLadderInput(text: string): LadderParseResult {
  const tokens = text.split(/[\s,]+/).filter(Boolean);
  if (tokens.length === 0) {
    return { sizes: null, error: "Enter at least one size (USD)." };
  }
  const sizes: number[] = [];
  for (const raw of tokens) {
    const cleaned = raw.replace(/[$,]/g, "");
    const isK = /k$/i.test(cleaned);
    const numPart = isK ? cleaned.slice(0, -1) : cleaned;
    if (!/^\d*\.?\d+$/.test(numPart)) {
      return { sizes: null, error: `\u201C${raw}\u201D isn’t a valid USD size.` };
    }
    const value = Number(numPart) * (isK ? 1000 : 1);
    if (!Number.isFinite(value) || value <= 0 || value > MAX_SIZE_USD) {
      return { sizes: null, error: `\u201C${raw}\u201D must be above $0 and up to $${MAX_SIZE_USD.toLocaleString()}.` };
    }
    if (!sizes.includes(value)) sizes.push(value);
  }
  if (sizes.length > MAX_SIZES) {
    return { sizes: null, error: `Up to ${MAX_SIZES} sizes — remove ${sizes.length - MAX_SIZES} extra.` };
  }
  // The ladder is always quoted and displayed smallest first, whatever order
  // the reader typed. Keeping entry order here contradicted the hint
  // ("Quoted smallest to largest") and the server's ascending contract.
  return { sizes: sizes.sort((a, b) => a - b), error: null };
}

/**
 * One USD amount as people type it: "50000", "$50,000", "50k", "1.5m".
 * Returns null for anything else, so the caller can restore the last value.
 */
export function parseUsdAmount(text: string): number | null {
  const cleaned = text.trim().replace(/[$,]/g, "").toLowerCase();
  const m = /^(\d*\.?\d+)([km]?)$/.exec(cleaned);
  if (!m) return null;
  const value = Number(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  return Number.isFinite(value) ? value : null;
}

/**
 * The ladder extended so its largest size is the exposure itself — the one
 * sounding that can prove coverage. Sizes above the exposure are dropped and
 * the 12-size limit keeps the largest sizes.
 */
export function ladderToExposure(ladder: number[], exposureUsd: number): number[] {
  const sizes = [...new Set([...ladder.filter((s) => s < exposureUsd), exposureUsd])].sort((a, b) => a - b);
  return sizes.slice(-MAX_SIZES);
}
