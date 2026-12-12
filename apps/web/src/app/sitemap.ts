import type { MetadataRoute } from "next";
import { demoWorkHref } from "@/components/landing/demo-work";
import { demoEnv, siteUrl } from "@/lib/env";

/** Public marketing routes. Studio, admin and API routes are private and left out. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "weekly", priority: 1, alternates: { languages: { es: `${base}/es` } } },
    { url: `${base}/es`, changeFrequency: "weekly", priority: 0.9, alternates: { languages: { en: `${base}/` } } },
    { url: `${base}/how-it-works`, changeFrequency: "monthly", priority: 0.8 },
  ];
  if (demoEnv().work) {
    entries.push({ url: `${base}/compare`, changeFrequency: "monthly", priority: 0.5 });
    entries.push({ url: `${base}${demoWorkHref()}`, changeFrequency: "monthly", priority: 0.6 });
  }
  return entries;
}
