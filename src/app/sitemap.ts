import type { MetadataRoute } from "next";
import { env } from "@/lib/env";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: env.siteUrl, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${env.siteUrl}/method`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
  ];
}
