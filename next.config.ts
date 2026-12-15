import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

/**
 * Content Security Policy. The app is a read-only analysis instrument: no user
 * HTML is ever rendered, external reads go only to our own /api routes, and
 * token icons are the single remote resource (arbitrary https hosts). Scripts
 * need 'unsafe-inline' because Next ships its bootstrap/flight payload as inline
 * script; in development React also needs 'unsafe-eval'. `object-src 'none'`,
 * `base-uri 'self'` and `frame-ancestors 'none'` close the common injection and
 * clickjacking vectors regardless.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Agent instruction files are not part of this repository; don't generate them on dev.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "Content-Security-Policy", value: CSP },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
        ],
      },
    ];
  },
  // cacheComponents (partial prerendering) is disabled: OpenNext/workerd still
  // hangs on staged renders (opennextjs#1450, #1468). This app is dynamic by
  // design — every route reads live provider state — so nothing is lost.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
