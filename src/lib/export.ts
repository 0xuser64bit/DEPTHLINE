/**
 * Report exports. Kept out of the component so the CSV contract (column
 * order, RFC-4180 quoting, formula-injection neutralization) is testable.
 */
import type { AnalysisReport } from "@/lib/types";

/**
 * RFC-4180 cell: quote when the value contains a comma, quote, or newline.
 * Provider-sourced text that begins with a formula character is prefixed
 * with an apostrophe so a spreadsheet treats it as text, not an expression.
 */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function num(n: number | undefined): string {
  return n === undefined || !Number.isFinite(n) ? "" : String(n);
}

/** The raw quote ladder as CSV — curators live in spreadsheets. */
export function ladderCsv(report: AnalysisReport): string {
  const header = [
    "sale_size_usd",
    "lane",
    "status",
    "reference_value_usd",
    "quoted_output_usd",
    "execution_cost_usd",
    "execution_cost_pct",
    "api_price_impact_pct",
    "worst_case_usd",
    "route_legs",
    "router",
    "quote_at_iso",
    "within_constraint",
  ];
  const rows = report.capacity.rows.map((r) => {
    const pass = r.status === "quoted" && (r.shortfallPct ?? Infinity) <= report.scenario.impactConstraintPct;
    return [
      r.sizeUsd,
      r.engine,
      r.status,
      num(r.referenceOutputUsd),
      num(r.outputUsd),
      num(r.shortfallUsd),
      num(r.shortfallPct),
      num(r.apiPriceImpactPct != null ? r.apiPriceImpactPct * 100 : undefined),
      num(r.worstCaseUsd),
      r.legs?.map((l) => `${l.label} ${l.percent}%`).join(" + ") ?? "",
      r.router ?? "",
      new Date(r.quoteAt).toISOString(),
      r.status === "quoted" ? String(pass) : "n/a",
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}
