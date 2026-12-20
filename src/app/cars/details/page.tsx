import { redirect } from "next/navigation";

/**
 * Old share links used /cars/details?slug=… — keep them working by
 * forwarding to the indexable /cars/[slug] route.
 */
export default async function LegacyCarDetailsPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const { slug } = await searchParams;
  redirect(slug ? `/cars/${encodeURIComponent(slug)}` : "/cars");
}
