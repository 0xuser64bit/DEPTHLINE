import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
