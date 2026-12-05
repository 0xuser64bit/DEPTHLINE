import { NextRequest } from "next/server";
import { ReportRequest, buildReport } from "@/lib/analysis/report";
import { saveReport, loadReport } from "@/lib/reportStore";
import { guard, errorResponse, okResponse } from "@/lib/api";


/** Build + persist a report from raw quote outputs (server recomputes everything). */
export async function POST(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("invalid_body", "request body must be JSON", 400);
  }
  const parsed = ReportRequest.safeParse(body);
  if (!parsed.success) {
    return errorResponse("invalid_report_input", "invalid report request", 400, parsed.error.issues);
  }

  try {
    const report = buildReport(parsed.data);
    const id = saveReport(report);
    return okResponse({ id, report });
  } catch (err) {
    return errorResponse("report_failed", "report assembly failed", 502, String(err instanceof Error ? err.message : err));
  }
}

/** Fetch a stored report (share links). */
export async function GET(req: NextRequest) {
  const blocked = guard(req);
  if (blocked) return blocked;
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !/^[a-z0-9]{10,14}$/.test(id)) {
    return errorResponse("invalid_id", "invalid report id", 400);
  }
  const report = loadReport(id);
  if (!report) {
    return errorResponse("expired", "report expired or not found — re-run the analysis", 404);
  }
  return okResponse({ id, report });
}
