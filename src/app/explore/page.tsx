import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ExploreBrowser } from "@/components/ExploreBrowser";
import { getAreaDirectory } from "@/lib/areas";
import { getApprovedSpots, getCities, getTags, tagsInUse } from "@/lib/queries";

/**
 * Built once a week and served from the CDN, like every other public page.
 *
 * It was `force-dynamic` -- the only public page that still woke a server up
 * for every visit, while being linked from the header of every other page and
 * listed in the sitemap. On 8 December the site was switched off mid-month for
 * exhausting its server-time allowance (6h 8m against 4h), and this page was
 * the largest uncapped contributor to it.
 *
 * What made it dynamic was the query string: filters were applied in Postgres,
 * so every combination was a different render. The whole catalogue is now
 * handed to the browser and filtered there (src/lib/spot-filter.ts), which
 * costs nothing extra to send -- the grid was always a client component
 * receiving every matching spot, so an unfiltered visit ships the same bytes
 * it always did.
 *
 * Three things fall out of that, beyond the bill:
 * - Filtering is instant. No round trip to Manila to tick "Open now".
 * - Crawlers can walk every filter combination for free, so the firewall rule
 *   challenging /explore can be narrowed or dropped -- it currently blocks
 *   Googlebot from reading Explore at all.
 * - "Open now" is judged against the visitor's clock rather than the build's,
 *   which on a page cached for a week is the difference between right and
 *   days out of date.
 */
export const revalidate = 604800;

/**
 * Deliberately takes no `searchParams`. Reading them here would make the route
 * dynamic again and undo the whole change.
 *
 * It used to read them to put `noindex` on filtered URLs. That is no longer
 * needed: a filtered view is not a separate page any more, every URL serves
 * the same prerendered document, and the canonical below points at the plain
 * one. robots.txt also still asks crawlers to leave `/explore?` alone.
 */
export const metadata: Metadata = {
  title: "Explore Coffee Shops & Restaurants in the Philippines",
  description:
    "Search and filter coffee shops and restaurants across the Philippines by city, vibe, and price. Find your next favorite spot on Navey.",
  alternates: { canonical: "/explore" },
};

export default async function ExplorePage() {
  // Unfiltered, once. These four used to run per request, with the catalogue
  // read repeated for every filter combination a visitor or crawler tried.
  const [spots, cities, areas, tags] = await Promise.all([
    getApprovedSpots(),
    getCities(),
    getAreaDirectory(),
    getTags().then(tagsInUse),
  ]);

  return (
    <>
      <Header />
      <main id="main" className="flex-1 px-6 py-10 md:px-12">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-heading text-3xl font-extrabold">Explore Spots</h1>
          <div className="flex gap-1 rounded-full bg-white p-1 shadow-[0_8px_24px_rgba(20,18,11,0.08)]">
            <span className="rounded-full bg-navey-ink px-4 py-1.5 text-xs font-bold text-navey-yellow">
              List
            </span>
            <Link
              href="/explore/map" prefetch={false}
              className="rounded-full px-4 py-1.5 text-xs font-bold text-navey-ink/60 hover:text-navey-ink"
            >
              Map
            </Link>
          </div>
        </div>

        {/* The vibe quiz already existed and was reachable from exactly one
            place: the sign-up flow. So the only people who could ever use it
            were people who had never used the site. Anybody browsing a list of
            fifty cafes and unable to choose is precisely who it was built for,
            and they had no way in. */}
        <Link
          href="/onboarding" prefetch={false}
          className="mt-3 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold shadow-[0_4px_12px_rgba(20,18,11,0.06)] hover:bg-navey-band"
        >
          <span aria-hidden>✨</span> Can&apos;t decide? Answer three questions
        </Link>

        {/* Required, not decorative: a client component that reads the query
            string has to sit inside a Suspense boundary or a static build
            fails outright. Everything above here is prerendered and in the
            HTML a crawler sees; only the filtered grid waits for the browser. */}
        <Suspense
          fallback={
            <p className="mt-2 text-sm text-navey-ink/60">Loading spots…</p>
          }
        >
          <ExploreBrowser spots={spots} cities={cities} areas={areas} tags={tags} />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
