/**
 * Explore's filtering moved from Postgres into the browser so the page could
 * be cached. These assert it still does the same thing it did in SQL -- the
 * risk of that move is not that it breaks loudly, but that one filter quietly
 * starts meaning something slightly different.
 *
 * The rules under test are the ones in getApprovedSpots (src/lib/queries.ts).
 */
import {
  distanceKm,
  formatDistance,
  filterSpots,
  filtersFromQuery,
  hasActiveFilters,
  queryFromFilters,
  NO_FILTERS,
  type ExploreFilters,
} from "../src/lib/spot-filter.ts";
import type { SpotWithTags } from "../src/lib/queries.ts";

let failures = 0;

function check(name: string, pass: boolean) {
  console.log(`  ${pass ? "ok  " : "FAIL"} ${name}`);
  if (!pass) failures++;
}

/** Monday 10:00 Manila is 02:00 UTC. Pinned so "open now" is decidable. */
const MONDAY_10AM = new Date("2026-12-07T02:00:00Z");

/**
 * Open 9am-6pm every day, written the way the database actually stores it.
 *
 * spot_hours.open_time is a `text` column holding "9:00 AM", not a Postgres
 * `time`. That matters: toIso24 does not accept seconds, so a fixture of
 * "09:00:00" reads as unreadable hours and quietly passes the wrong test.
 * Checked against the live table rather than assumed.
 */
const NINE_TO_SIX = Array.from({ length: 7 }, (_, day) => ({
  day_of_week: day,
  open_time: "9:00 AM",
  close_time: "6:00 PM",
  is_closed: false,
  is_24_hours: false,
}));

const ALWAYS_SHUT = Array.from({ length: 7 }, (_, day) => ({
  day_of_week: day,
  open_time: null,
  close_time: null,
  is_closed: true,
  is_24_hours: false,
}));

function spot(overrides: Partial<SpotWithTags> = {}): SpotWithTags {
  return {
    id: "1",
    name: "Kape Tayo",
    category: "coffee_shop",
    price_range: "PP",
    city: "Makati",
    district: "Poblacion",
    lat: 14.5547,
    lng: 121.0244,
    province: "Metro Manila",
    hidden_gem: false,
    description: "A quiet corner with good light.",
    saveCount: 3,
    tags: ["Quiet", "Good wifi"],
    coverPhoto: null,
    openState: "open",
    hours: NINE_TO_SIX,
    amenities: { wifi: "good", power_outlets: "plenty", has_aircon: true },
    createdAt: "2026-01-01T00:00:00Z",
    ...overrides,
  } as SpotWithTags;
}

function withFilters(overrides: Partial<ExploreFilters>): ExploreFilters {
  return { ...NO_FILTERS, ...overrides };
}

/** Names of the spots that survive, for readable assertions. */
function names(spots: SpotWithTags[], filters: Partial<ExploreFilters>) {
  return filterSpots(spots, withFilters(filters), MONDAY_10AM).map((s) => s.name);
}

// --- search ---------------------------------------------------------------

const searchable = [
  spot({ id: "1", name: "Kape Tayo", city: "Makati", description: "Quiet corner" }),
  spot({ id: "2", name: "Bean There", city: "Cebu", description: "Loud and busy" }),
];

check("no filters keeps everything", names(searchable, {}).length === 2);
check("search matches the name", names(searchable, { search: "kape" })[0] === "Kape Tayo");
check("search ignores case", names(searchable, { search: "KAPE" })[0] === "Kape Tayo");
check("search matches the city", names(searchable, { search: "cebu" })[0] === "Bean There");
check(
  "search matches the description",
  names(searchable, { search: "loud" })[0] === "Bean There"
);
check("search matches part of a word", names(searchable, { search: "ape" }).length === 1);
check("whitespace-only search filters nothing", names(searchable, { search: "  " }).length === 2);
check("a search that matches nothing returns nothing", names(searchable, { search: "zzz" }).length === 0);

// --- plain column filters -------------------------------------------------

const mixed = [
  spot({ id: "1", name: "A", category: "coffee_shop", city: "Makati", district: "Poblacion", price_range: "P" }),
  spot({ id: "2", name: "B", category: "restaurant", city: "Cebu", district: "Lahug", price_range: "PPP" }),
];

check("category narrows", names(mixed, { category: "restaurant" })[0] === "B");
check("city narrows", names(mixed, { city: "Makati" })[0] === "A");
check("neighbourhood narrows", names(mixed, { district: "Lahug" })[0] === "B");
check("price narrows", names(mixed, { price: "PPP" })[0] === "B");
check(
  "a city nobody has matches nothing, rather than everything",
  names(mixed, { city: "Tagaytay" }).length === 0
);
check(
  "filters combine, they do not widen",
  names(mixed, { category: "restaurant", city: "Makati" }).length === 0
);

// --- amenities ------------------------------------------------------------

const places = [
  spot({ id: "1", name: "Workable", amenities: { wifi: "good", power_outlets: "few", has_aircon: true } }),
  spot({ id: "2", name: "No outlets", amenities: { wifi: "good", power_outlets: "none", has_aircon: false } }),
  spot({ id: "3", name: "Bad wifi", amenities: { wifi: "poor", power_outlets: "plenty", has_aircon: null } }),
];

check("can work here wants good wifi AND outlets", names(places, { workFriendly: true })[0] === "Workable");
check("can work here rejects good wifi with no outlets", !names(places, { workFriendly: true }).includes("No outlets"));
check("can work here rejects outlets with poor wifi", !names(places, { workFriendly: true }).includes("Bad wifi"));
check("aircon wants a definite yes", names(places, { aircon: true })[0] === "Workable");
check(
  "aircon treats unknown as no, not as yes",
  !names(places, { aircon: true }).includes("Bad wifi")
);

// --- tags -----------------------------------------------------------------

const tagged = [
  spot({ id: "1", name: "Both", tags: ["Quiet", "Pet friendly"] }),
  spot({ id: "2", name: "One", tags: ["Quiet"] }),
];

check("one tag narrows", names(tagged, { tags: ["Quiet"] }).length === 2);
check(
  "two tags mean both, not either",
  names(tagged, { tags: ["Quiet", "Pet friendly"] }).length === 1
);

// --- open now -------------------------------------------------------------

const byHours = [
  spot({ id: "1", name: "Open", hours: NINE_TO_SIX }),
  spot({ id: "2", name: "Shut", hours: ALWAYS_SHUT }),
  spot({ id: "3", name: "Unknown", hours: [] }),
];

// The format itself, guarded. If spot_hours ever becomes a real `time`
// column, PostgREST starts returning "09:00:00", toIso24 rejects it, and
// every listing on the site silently reads as "hours unknown" -- no error,
// no failing page, just the Open/Closed badge quietly disappearing.
check(
  "the stored time format is one the hours parser accepts",
  filterSpots([spot({ hours: NINE_TO_SIX })], withFilters({ openNow: true }), MONDAY_10AM).length === 1
);

check("open now keeps what is open", names(byHours, { openNow: true })[0] === "Open");
check("open now drops what is closed", !names(byHours, { openNow: true }).includes("Shut"));
check(
  "open now drops unreadable hours rather than guessing",
  !names(byHours, { openNow: true }).includes("Unknown")
);
check(
  "open now is judged on the clock, not the stale openState baked into the page",
  filterSpots(
    [spot({ name: "Shut", hours: ALWAYS_SHUT, openState: "open" })],
    withFilters({ openNow: true }),
    MONDAY_10AM
  ).length === 0
);

// --- sorting --------------------------------------------------------------

const sortable = [
  spot({ id: "1", name: "Older", saveCount: 10, createdAt: "2026-01-01T00:00:00Z" }),
  spot({ id: "2", name: "Newer", saveCount: 2, createdAt: "2026-06-01T00:00:00Z" }),
];

check("default sort is newest first", names(sortable, {})[0] === "Newer");
check("most saved sorts by saves", names(sortable, { sort: "most_saved" })[0] === "Older");
check("newest and recommended agree, as they always have",
  names(sortable, { sort: "newest" })[0] === names(sortable, { sort: "recommended" })[0]);

// --- the query string -----------------------------------------------------

check("an empty filter set is an empty query", queryFromFilters(NO_FILTERS) === "");
check("no filters means no active filters", !hasActiveFilters(NO_FILTERS));
check("sort alone is not an active filter", !hasActiveFilters(withFilters({ sort: "most_saved" })));
check("a search is an active filter", hasActiveFilters(withFilters({ search: "kape" })));

const roundTrip = withFilters({
  search: "kape",
  category: "coffee_shop",
  city: "Makati",
  district: "Poblacion",
  price: "PP",
  openNow: true,
  workFriendly: true,
  aircon: true,
  tags: ["Quiet", "Pet friendly"],
  sort: "most_saved",
});

check(
  "every filter survives a trip through the URL and back",
  JSON.stringify(filtersFromQuery(new URLSearchParams(queryFromFilters(roundTrip)))) ===
    JSON.stringify(roundTrip)
);
check(
  "an unrecognised sort falls back rather than throwing",
  filtersFromQuery(new URLSearchParams("sort=sideways")).sort === "recommended"
);
check(
  "an empty query reads as no filters",
  JSON.stringify(filtersFromQuery(new URLSearchParams(""))) === JSON.stringify(NO_FILTERS)
);

// --- distance -------------------------------------------------------------

// Real coordinates, so the numbers mean something. Makati City Hall to BGC
// is about 4 km on the ground; Makati to Cebu is about 570 km.
const MAKATI = { lat: 14.5547, lng: 121.0244 };
const BGC = { lat: 14.5509, lng: 121.0513 };
const CEBU = { lat: 10.3157, lng: 123.8854 };

const makatiToBgc = distanceKm(MAKATI, BGC);
const makatiToCebu = distanceKm(MAKATI, CEBU);

check("distance to the same point is zero", distanceKm(MAKATI, MAKATI) === 0);
check("Makati to BGC is a few km", makatiToBgc > 2 && makatiToBgc < 5);
check("Makati to Cebu is several hundred km", makatiToCebu > 500 && makatiToCebu < 650);
check("distance is the same both ways", Math.abs(distanceKm(BGC, MAKATI) - makatiToBgc) < 1e-9);
check(
  "longitude is not treated as flat",
  // A degree of longitude in Manila is ~107 km, not the ~111 km of latitude.
  // A naive sqrt(dLat^2 + dLng^2) * 111 would make these two equal.
  Math.abs(
    distanceKm({ lat: 14.5, lng: 121 }, { lat: 14.5, lng: 122 }) -
      distanceKm({ lat: 14.5, lng: 121 }, { lat: 15.5, lng: 121 })
  ) > 3
);

check("metres under a kilometre", formatDistance(0.35) === "350 m");
check("one decimal under ten km", formatDistance(4.26) === "4.3 km");
check("whole km beyond ten", formatDistance(573.4) === "573 km");

const spread = [
  spot({ id: "far", name: "Cebu", lat: CEBU.lat, lng: CEBU.lng }),
  spot({ id: "near", name: "BGC", lat: BGC.lat, lng: BGC.lng }),
  spot({ id: "nopin", name: "No pin", lat: null, lng: null }),
];

const nearest = filterSpots(spread, withFilters({ sort: "nearest" }), MONDAY_10AM, MAKATI);
check("nearest puts the closest first", nearest[0].name === "BGC");
check("nearest puts the far one next", nearest[1].name === "Cebu");
check("a listing with no pin sorts last, not out", nearest[2].name === "No pin" && nearest.length === 3);
check(
  "nearest without a shared position falls back rather than inventing an order",
  filterSpots(spread, withFilters({ sort: "nearest" }), MONDAY_10AM, null).length === 3
);
check(
  "nearest still respects the filters",
  filterSpots(spread, withFilters({ sort: "nearest", search: "BGC" }), MONDAY_10AM, MAKATI).length === 1
);
check("nearest survives the URL round trip", filtersFromQuery(new URLSearchParams("sort=nearest")).sort === "nearest");

console.log("");
if (failures > 0) {
  console.error(`FAILED ${failures} spot-filter checks`);
  process.exit(1);
}
console.log("All spot-filter checks passed");
