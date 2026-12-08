import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

/**
 * /analyze/* is per-user, ephemeral analysis state (and share fragments are
 * client-side only) — nothing there belongs in an index. The two durable
 * surfaces are the landing page and the method reference.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/", "/analyze/"],
      },
    ],
    sitemap: `${env.siteUrl}/sitemap.xml`,
    host: env.siteUrl,
  };
}
