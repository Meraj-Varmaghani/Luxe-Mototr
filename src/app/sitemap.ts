import type { MetadataRoute } from "next";
import { carSitemapEntries } from "@/lib/cars-repo";
import { ROUTES, SITE } from "@/lib/site";

// New cars are added at runtime; a cached sitemap would omit them until rebuild.
export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  const weights: Record<string, { priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }> = {
    "/": { priority: 1, changeFrequency: "weekly" },
    "/cars": { priority: 0.9, changeFrequency: "weekly" },
    "/about": { priority: 0.7, changeFrequency: "monthly" },
    "/contact": { priority: 0.7, changeFrequency: "monthly" },
    "/terms": { priority: 0.3, changeFrequency: "yearly" },
    "/privacy": { priority: 0.3, changeFrequency: "yearly" },
  };

  const pages: MetadataRoute.Sitemap = ROUTES.map((route) => ({
    url: `${SITE.url}${route === "/" ? "" : route}`,
    lastModified,
    changeFrequency: weights[route]?.changeFrequency ?? "monthly",
    priority: weights[route]?.priority ?? 0.6,
  }));

  const cars: MetadataRoute.Sitemap = carSitemapEntries().map((entry) => {
    const updated = new Date(entry.updatedAt);
    return {
      url: `${SITE.url}/cars/${entry.slug}`,
      lastModified: Number.isNaN(updated.getTime()) ? lastModified : updated,
      changeFrequency: "weekly",
      priority: 0.7,
    };
  });

  return [...pages, ...cars];
}
