"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { PaginatedSpotGrid } from "@/components/PaginatedSpotGrid";
import { SPOT_CATEGORIES } from "@/lib/categories";
import {
  filterSpots,
  filtersFromQuery,
  hasActiveFilters,
  queryFromFilters,
  spotDistanceKm,
  type ExploreFilters,
  type ExploreSort,
  type Origin,
} from "@/lib/spot-filter";
import type { SpotWithTags } from "@/lib/queries";

/**
 * Explore's filtering, moved off the server.
 *
 * The page above this is built once and served from the CDN. Everything that
 * depends on the query string happens here, in the browser, against the full
 * catalogue handed down as a prop -- so a filtered Explore costs the host
 * nothing at all, however many filter combinations a crawler walks.
 *
 * Filtering is also instant now, which is the part a visitor notices: tapping
 * "Open now" no longer waits for a round trip to Manila and back.
 */

const CATEGORIES = [{ value: "", label: "All categories" }, ...SPOT_CATEGORIES];

const PRICE_OPTIONS = [
  { value: "", label: "Any price" },
  { value: "P", label: "₱ Budget" },
  { value: "PP", label: "₱₱ Mid-range" },
  { value: "PPP", label: "₱₱₱ Splurge" },
];

const SORT_OPTIONS: { value: ExploreSort; label: string }[] = [
  { value: "recommended", label: "Recommended" },
  { value: "newest", label: "Newest" },
  { value: "most_saved", label: "Most Saved" },
  { value: "nearest", label: "Nearest to me" },
];

/**
 * Whether the visitor has shared where they are.
 *
 * "idle" is the ordinary state and the one that matters: the position is
 * never asked for on arrival. A page that demands your location before it
 * will show you anything is one people close. It is requested when somebody
 * chooses "Nearest to me", which is both a clear reason and the user gesture
 * browsers increasingly want before they will even show the prompt.
 */
type GeoState = "idle" | "asking" | "ready" | "denied" | "unavailable";

export type ExploreTag = { id: number; label: string; icon?: string | null };
export type ExploreArea = { citySlug: string; districtSlug: string; district: string };

export function ExploreBrowser({
  spots,
  cities,
  areas,
  tags,
}: {
  spots: SpotWithTags[];
  cities: string[];
  areas: ExploreArea[];
  tags: ExploreTag[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Derived from the query string, and memoised on it, so that `filters` is a
  // stable value rather than a fresh object every render -- which keeps the
  // filtering below honest about what it depends on.
  const query = searchParams.toString();
  const filters = useMemo(() => filtersFromQuery(new URLSearchParams(query)), [query]);

  /**
   * One timestamp per render rather than one per card, so two spots with
   * identical hours can never disagree about whether they are open. Held in
   * state so that typing in the search box does not silently re-judge open
   * state against a new clock mid-interaction.
   */
  const [now] = useState(() => new Date());

  const [origin, setOrigin] = useState<Origin | null>(null);
  const [geo, setGeo] = useState<GeoState>("idle");

  /**
   * Called from the sort control, never from an effect -- so the browser's
   * permission prompt always follows something the person just did.
   */
  function askWhereTheyAre() {
    if (origin || geo === "asking") return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeo("unavailable");
      return;
    }
    setGeo("asking");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setOrigin({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setGeo("ready");
      },
      (error) => {
        // PERMISSION_DENIED is a decision; anything else is a failure, and the
        // two deserve different words.
        setGeo(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable");
      },
      // A rough position is plenty for ordering a list, and asking for a
      // precise one costs battery and seconds.
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  }

  const visible = useMemo(
    () => filterSpots(spots, filters, now, origin),
    [spots, filters, now, origin]
  );

  /** Only computed when it will be shown, which is only when sorting by it. */
  const distances = useMemo(() => {
    if (filters.sort !== "nearest" || !origin) return null;
    return new Map(
      visible.map((spot) => [spot.id, spotDistanceKm(spot, origin)] as const)
    );
  }, [visible, filters.sort, origin]);

  const active = hasActiveFilters(filters);

  function hrefFor(overrides: Partial<ExploreFilters>): string {
    const query = queryFromFilters({ ...filters, ...overrides });
    return query ? `/explore?${query}` : "/explore";
  }

  function go(overrides: Partial<ExploreFilters>) {
    // scroll: false -- changing a filter should leave you where you were
    // looking, not throw you back to the top of the page.
    router.push(hrefFor(overrides), { scroll: false });
  }

  return (
    <>
      <p className="mt-2 text-sm text-navey-ink/60">
        {visible.length} spot{visible.length === 1 ? "" : "s"} found
      </p>

      {/* Says what is happening with the position, including the cases where
          nothing is: a list silently not sorted the way it was asked to be is
          worse than one that says why. Only ever shown when it was asked for. */}
      {filters.sort === "nearest" && geo !== "ready" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 bg-navey-band px-4 py-3 text-sm">
          {geo === "asking" && <span>Finding where you are…</span>}
          {geo === "idle" && (
            <>
              <span className="text-navey-ink/75">
                Share your location to sort by what is closest.
              </span>
              <button
                type="button"
                onClick={askWhereTheyAre}
                className="bg-navey-ink px-4 py-1.5 text-xs font-bold text-navey-yellow"
              >
                Use my location
              </button>
            </>
          )}
          {geo === "denied" && (
            <span className="text-navey-ink/75">
              Location is off for this site, so these are in the usual order.
              Turn it on in your browser settings to sort by distance.
            </span>
          )}
          {geo === "unavailable" && (
            <span className="text-navey-ink/75">
              Your location could not be found, so these are in the usual
              order.
            </span>
          )}
        </div>
      )}

      <form
        className="mt-6 flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          go({
            search: String(data.get("q") ?? ""),
            category: String(data.get("category") ?? ""),
            city: String(data.get("city") ?? ""),
            district: String(data.get("area") ?? ""),
            price: String(data.get("price") ?? ""),
            sort: String(data.get("sort") ?? "recommended") as ExploreSort,
          });
        }}
      >
        <div className="relative min-w-[200px] flex-1">
          <input
            type="text"
            name="q"
            // Keyed on the URL value so that clearing the search, or arriving
            // on a shared link, actually shows what the URL says.
            key={`q-${filters.search}`}
            defaultValue={filters.search}
            placeholder="Search spots, cities, vibes..."
            className="w-full rounded-full bg-white px-4 py-2 pr-9 text-base sm:text-sm shadow-[0_8px_24px_rgba(20,18,11,0.08)] outline-none"
          />
          {filters.search && (
            <button
              type="button"
              onClick={() => go({ search: "" })}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-navey-ink/50 hover:text-navey-ink"
            >
              ×
            </button>
          )}
        </div>
        <select
          name="category"
          key={`category-${filters.category}`}
          defaultValue={filters.category}
          className="rounded-full bg-white px-4 py-2 text-base sm:text-sm shadow-[0_8px_24px_rgba(20,18,11,0.08)]"
        >
          {CATEGORIES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          name="city"
          key={`city-${filters.city}`}
          defaultValue={filters.city}
          className="rounded-full bg-white px-4 py-2 text-base sm:text-sm shadow-[0_8px_24px_rgba(20,18,11,0.08)]"
        >
          <option value="">All cities</option>
          {cities.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {areas.length > 0 && (
          <select
            name="area"
            key={`area-${filters.district}`}
            defaultValue={filters.district}
            className="rounded-full bg-white px-4 py-2 text-base shadow-[0_8px_24px_rgba(20,18,11,0.08)] sm:text-sm"
          >
            <option value="">All neighbourhoods</option>
            {areas.map((area) => (
              <option key={`${area.citySlug}-${area.districtSlug}`} value={area.district}>
                {area.district}
              </option>
            ))}
          </select>
        )}
        <select
          name="price"
          key={`price-${filters.price}`}
          defaultValue={filters.price}
          className="rounded-full bg-white px-4 py-2 text-base shadow-[0_8px_24px_rgba(20,18,11,0.08)] sm:text-sm"
        >
          {PRICE_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {/* Applies on change rather than waiting for Search. Reordering a list
            is not a query you compose; and "Nearest to me" has to ask for the
            position at the moment it is chosen, while the browser still counts
            it as something the person just did. */}
        <select
          name="sort"
          key={`sort-${filters.sort}`}
          defaultValue={filters.sort}
          onChange={(event) => {
            const next = event.target.value as ExploreSort;
            if (next === "nearest") askWhereTheyAre();
            go({ sort: next });
          }}
          className="rounded-full bg-white px-4 py-2 text-base sm:text-sm shadow-[0_8px_24px_rgba(20,18,11,0.08)]"
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              Sort: {option.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-full bg-navey-ink px-5 py-2 text-sm font-bold text-navey-yellow"
        >
          Search
        </button>
      </form>

      {/* These were links with prefetch={false}, because each one used to be a
          full server render of a page nobody had clicked -- a dozen of them
          visible at once meant opening Explore quietly asked the server for
          Explore a dozen more times. They are buttons now: changing a filter
          no longer involves a server at all, so there is nothing to prefetch
          and nothing to spend. */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => go({ openNow: !filters.openNow })}
          aria-pressed={filters.openNow}
          className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
            filters.openNow
              ? "bg-green-700 text-white"
              : "bg-white text-navey-ink shadow-[0_4px_12px_rgba(20,18,11,0.06)]"
          }`}
        >
          {filters.openNow ? "● Open now" : "○ Open now"}
        </button>
        <button
          type="button"
          onClick={() => go({ workFriendly: !filters.workFriendly })}
          aria-pressed={filters.workFriendly}
          className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
            filters.workFriendly
              ? "bg-navey-ink text-navey-yellow"
              : "bg-white text-navey-ink shadow-[0_4px_12px_rgba(20,18,11,0.06)]"
          }`}
        >
          {filters.workFriendly ? "● Can work here" : "○ Can work here"}
        </button>
        <button
          type="button"
          onClick={() => go({ aircon: !filters.aircon })}
          aria-pressed={filters.aircon}
          className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
            filters.aircon
              ? "bg-navey-ink text-navey-yellow"
              : "bg-white text-navey-ink shadow-[0_4px_12px_rgba(20,18,11,0.06)]"
          }`}
        >
          {filters.aircon ? "● Aircon" : "○ Aircon"}
        </button>
        {tags.map((option) => {
          const isActive = filters.tags.includes(option.label);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                go({
                  tags: isActive
                    ? filters.tags.filter((tag) => tag !== option.label)
                    : [...filters.tags, option.label],
                })
              }
              className={`rounded-full px-4 py-2 text-xs font-semibold ${
                isActive ? "bg-navey-ink text-navey-yellow" : "bg-white"
              }`}
            >
              {option.icon && (
                <span aria-hidden className="mr-1">
                  {option.icon}
                </span>
              )}
              {option.label}
            </button>
          );
        })}
        {active && (
          <Link
            href="/explore"
            prefetch={false}
            className="rounded-full px-4 py-2 text-xs font-semibold text-navey-ink/50 hover:text-navey-ink"
          >
            Clear all
          </Link>
        )}
      </div>

      {!active && cities.length > 0 && (
        <div className="mt-6">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-navey-ink/50">
            Trending cities
          </p>
          <div className="flex flex-wrap gap-2">
            {cities.slice(0, 8).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => go({ city: option })}
                className="rounded-full bg-white px-4 py-2 text-xs font-semibold hover:bg-navey-band"
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="mt-16 flex flex-col items-center gap-3 text-center">
          <span className="text-4xl" aria-hidden>
            🔍
          </span>
          <h2 className="font-heading text-xl font-extrabold">
            {filters.search
              ? `No spots found for "${filters.search}"`
              : "No spots match your filters yet"}
          </h2>
          <p className="max-w-sm text-sm text-navey-ink/60">
            Try a different city or vibe — or be the first to add it.
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-3">
            {active && (
              <Link
                href="/explore"
                prefetch={false}
                className="rounded-full border border-black/10 bg-white px-5 py-2 text-sm font-bold hover:bg-navey-band"
              >
                Clear filters
              </Link>
            )}
            <Link
              href="/submit-a-spot" prefetch={false}
              className="rounded-full bg-navey-ink px-5 py-2 text-sm font-bold text-navey-yellow hover:bg-navey-ink/80"
            >
              Submit a Spot
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8">
          <PaginatedSpotGrid spots={visible} distances={distances} />
        </div>
      )}
    </>
  );
}
