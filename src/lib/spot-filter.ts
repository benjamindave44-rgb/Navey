/**
 * Explore's filtering, as a pure function.
 *
 * It used to run in Postgres, once per request, because `/explore` was
 * `force-dynamic`. That made the one public page everybody lands on the only
 * one that woke a server up -- and it is linked from the header of every other
 * page and listed in the sitemap. Server CPU is what took the site down on
 * 8 December (6h 8m against an allowance of 4h), so the page is now built once
 * and the filtering happens on the visitor's own phone.
 *
 * This costs nothing extra to send. The grid was always a client component
 * receiving every matching spot, so an unfiltered visit -- which is what a
 * crawler and most people see -- ships exactly the same bytes it did before.
 *
 * The rules below deliberately mirror `getApprovedSpots` in queries.ts. Where
 * that function used SQL, the equivalent is spelled out here; where it already
 * filtered in JavaScript (tags, open now) the code is the same shape. If one
 * changes, change the other.
 */
// Relative, with extensions, and the queries import is type-only: that keeps
// this module loadable by `node --experimental-strip-types` so the rules can
// be tested directly, the same reason open-status.ts imports hours.ts this
// way. A type-only import is erased, so the server-side Supabase client that
// queries.ts pulls in never reaches the browser or the test.
import { openStatus } from "./open-status.ts";
import type { SpotSort, SpotWithTags } from "./queries.ts";

export type ExploreFilters = {
  search: string;
  category: string;
  city: string;
  district: string;
  price: string;
  openNow: boolean;
  workFriendly: boolean;
  aircon: boolean;
  tags: string[];
  sort: SpotSort;
};

export const NO_FILTERS: ExploreFilters = {
  search: "",
  category: "",
  city: "",
  district: "",
  price: "",
  openNow: false,
  workFriendly: false,
  aircon: false,
  tags: [],
  sort: "recommended",
};

const SORTS: SpotSort[] = ["recommended", "newest", "most_saved"];

/**
 * The query string is still the source of truth, exactly as before: a filtered
 * Explore is still a shareable, bookmarkable URL. What changed is only who
 * reads it -- the browser now, rather than a server render per visit.
 */
export function filtersFromQuery(params: URLSearchParams): ExploreFilters {
  const sort = params.get("sort") ?? "";
  return {
    search: params.get("q") ?? "",
    category: params.get("category") ?? "",
    city: params.get("city") ?? "",
    district: params.get("area") ?? "",
    price: params.get("price") ?? "",
    openNow: params.get("open") === "now",
    workFriendly: params.get("work") === "1",
    aircon: params.get("aircon") === "1",
    tags: (params.get("tags") ?? "")
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
    sort: (SORTS as string[]).includes(sort) ? (sort as SpotSort) : "recommended",
  };
}

/** The inverse, for building the href of a filter chip. Empty values are left
 *  out so an unfiltered Explore stays a bare `/explore`. */
export function queryFromFilters(filters: ExploreFilters): string {
  const query = new URLSearchParams();
  const pairs: [string, string][] = [
    ["q", filters.search],
    ["category", filters.category],
    ["city", filters.city],
    ["area", filters.district],
    ["price", filters.price],
    ["open", filters.openNow ? "now" : ""],
    ["work", filters.workFriendly ? "1" : ""],
    ["aircon", filters.aircon ? "1" : ""],
    ["tags", filters.tags.join(",")],
    ["sort", filters.sort === "recommended" ? "" : filters.sort],
  ];
  for (const [key, value] of pairs) if (value) query.set(key, value);
  return query.toString();
}

/** Sort is not a filter: it reorders, it never hides, so it is left out. */
export function hasActiveFilters(filters: ExploreFilters): boolean {
  return Boolean(
    filters.search ||
      filters.category ||
      filters.city ||
      filters.district ||
      filters.price ||
      filters.openNow ||
      filters.workFriendly ||
      filters.aircon ||
      filters.tags.length > 0
  );
}

/** `name.ilike.%term%,city.ilike.%term%,description.ilike.%term%` in SQL. */
function matchesSearch(spot: SpotWithTags, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  return (
    spot.name.toLowerCase().includes(needle) ||
    spot.city.toLowerCase().includes(needle) ||
    (spot.description ?? "").toLowerCase().includes(needle)
  );
}

/**
 * "Can work here" is one control, not three: good wifi and at least a few
 * outlets. Same pair the partial index in migration 0039 covers.
 */
function canWorkHere(spot: SpotWithTags): boolean {
  return (
    spot.amenities.wifi === "good" &&
    ["few", "plenty"].includes(spot.amenities.power_outlets ?? "")
  );
}

/**
 * `now` is passed in rather than read here so a test can pin it, and so the
 * whole grid is judged against one timestamp -- computing per card could
 * straddle a minute boundary and show two spots with identical hours
 * differently.
 *
 * Open state is recomputed rather than read from `spot.openState`, which was
 * worked out when the page was built and on a page cached for a week may be
 * days old. This is the same reason OpenBadge recomputes it.
 */
export function filterSpots(
  spots: SpotWithTags[],
  filters: ExploreFilters,
  now: Date
): SpotWithTags[] {
  const matched = spots.filter((spot) => {
    if (!matchesSearch(spot, filters.search)) return false;
    if (filters.category && spot.category !== filters.category) return false;
    if (filters.city && spot.city !== filters.city) return false;
    if (filters.district && spot.district !== filters.district) return false;
    if (filters.price && spot.price_range !== filters.price) return false;
    if (filters.workFriendly && !canWorkHere(spot)) return false;
    if (filters.aircon && spot.amenities.has_aircon !== true) return false;
    // Every selected tag, not any of them: narrowing, the way a person reading
    // two chips expects.
    if (!filters.tags.every((tag) => spot.tags.includes(tag))) return false;
    // "unknown" is excluded on purpose -- a listing with no readable hours is
    // not a promise that it is open.
    if (filters.openNow && openStatus(spot.hours, now) !== "open") return false;
    return true;
  });

  // Matches the server's ordering: save_count for "most saved", newest first
  // otherwise. "Recommended" and "newest" have always been the same ordering
  // here; that is preserved rather than quietly invented away.
  return matched.sort((a, b) =>
    filters.sort === "most_saved"
      ? b.saveCount - a.saveCount
      : b.createdAt.localeCompare(a.createdAt)
  );
}
