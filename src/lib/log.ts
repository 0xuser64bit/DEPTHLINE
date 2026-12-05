/**
 * Minimal structured logger — server only. Emits single-line JSON so it greps
 * well in Cloudflare logs; provider calls optionally logged for quota audits.
 */
import { env } from "@/lib/env";

type Level = "debug" | "info" | "warn" | "error";

const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const min: number = env.nodeEnv === "production" ? 20 : 10;

function emit(level: Level, msg: string, fields?: Record<string, unknown>) {
  if (ORDER[level] < min) return;
  const line = JSON.stringify({ t: Date.now(), lvl: level, msg, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  debug: (msg: string, fields?: Record<string, unknown>) => emit("debug", msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => emit("info", msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => emit("warn", msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => emit("error", msg, fields),
  provider: (provider: string, op: string, ms: number, extra?: Record<string, unknown>) => {
    if (!env.logProviderCalls) return;
    emit("debug", `provider:${provider}`, { op, ms, ...extra });
  },
};
