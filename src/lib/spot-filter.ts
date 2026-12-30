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

/**
 * "nearest" exists only here, not in SpotSort.
 *
 * The server's sort values map onto SQL `order by` clauses, and there is no
 * such clause for "close to a person who has not asked the server anything".
 * Distance is worked out in the browser, from a position the visitor chose to
 * share, so it stays a client-side concept and getApprovedSpots keeps its
 * narrower type.
 */
export type ExploreSort = SpotSort | "nearest";

/** Where the visitor is, once they have agreed to say. */
export type Origin = { lat: number; lng: number };

const EARTH_RADIUS_KM = 6371;

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Great-circle distance, which is the honest one for "how far is that cafe".
 *
 * Treating latitude and longitude as flat coordinates is tempting and wrong:
 * a degree of longitude is about 110 km at the equator and shrinks towards the
 * poles, so in Manila -- 14.6 degrees north -- it is roughly 107 km against
 * 111 km for a degree of latitude. Close enough to look right on a short list
 * and wrong enough to put the third-nearest place first.
 */
export function distanceKm(from: Origin, to: Origin): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** How far a spot is from the visitor, or null if either end is unknown. */
export function spotDistanceKm(spot: SpotWithTags, origin: Origin | null): number | null {
  if (!origin || spot.lat === null || spot.lng === null) return null;
  return distanceKm(origin, { lat: spot.lat, lng: spot.lng });
}

/** "350 m" under a kilometre, "1.2 km" under ten, "14 km" beyond. */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000 / 50) * 50} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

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
  sort: ExploreSort;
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

const SORTS: ExploreSort[] = ["recommended", "newest", "most_saved", "nearest"];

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
    sort: (SORTS as string[]).includes(sort) ? (sort as ExploreSort) : "recommended",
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
  now: Date,
  /**
   * Where the visitor is, when they have shared it. Only "nearest" uses it,
   * and without it that sort falls back to the default order rather than
   * inventing one -- the caller is responsible for saying so in the interface.
   */
  origin: Origin | null = null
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
  if (filters.sort === "nearest" && origin) {
    // Measured once per spot rather than on every comparison: a sort makes
    // O(n log n) comparisons, and this is trigonometry.
    const byId = new Map(
      matched.map((spot) => [spot.id, spotDistanceKm(spot, origin)])
    );
    return matched.slice().sort((a, b) => {
      // `?? null` because Map.get widens to undefined; an id missing from the
      // map and a spot with no pin mean the same thing here.
      const da = byId.get(a.id) ?? null;
      const db = byId.get(b.id) ?? null;
      // A listing with no pin sorts last rather than disappearing, and two of
      // them keep their previous order relative to each other.
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    });
  }

  return matched.sort((a, b) =>
    filters.sort === "most_saved"
      ? b.saveCount - a.saveCount
      : b.createdAt.localeCompare(a.createdAt)
  );
}
