import Image from "next/image";
import { categoryLabel } from "@/lib/categories";
import { formatDistance } from "@/lib/spot-filter";
import { OpenBadge } from "@/components/OpenBadge";
import Link from "next/link";
import type { SpotWithTags } from "@/lib/queries";
import { SaveHeartButton } from "@/components/SaveHeartButton";
import { cardAmenitySummary } from "@/lib/amenities";
import { isRecentlyAdded } from "@/lib/time";


export function SpotCard({
  spot,
  trending = false,
  showSaveButton = false,
  saved = false,
  rank,
  showDescription = false,
  distanceKm = null,
}: {
  spot: SpotWithTags;
  trending?: boolean;
  showSaveButton?: boolean;
  saved?: boolean;
  rank?: number;
  showDescription?: boolean;
  /**
   * Shown only when Explore is sorting by distance. Without it the order looks
   * arbitrary -- somebody needs to see why this cafe came before that one.
   */
  distanceKm?: number | null;
}) {
  const amenitySummary = cardAmenitySummary(spot.amenities);

  return (
    <Link
      href={`/spots/${spot.id}`}
      // Eight to twenty of these sit on a page, and Next fetches the target
      // of every one that scrolls into view. Measured on the homepage: that
      // was most of the requests a single visit made, for pages nobody had
      // clicked. CDN requests are their own metered allowance, and the pages
      // are prerendered anyway, so opening one is fast without this.
      prefetch={false}
      className="navey-arch-card group flex flex-col overflow-hidden bg-white shadow-[0_8px_24px_rgba(20,18,11,0.08)] transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_16px_32px_rgba(20,18,11,0.14)] active:scale-[0.98]"
    >
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-navey-band text-4xl">
        {spot.coverPhoto ? (
          <Image
            src={spot.coverPhoto}
            alt={spot.name}
            fill
            // Cards sit two-up on phones and up to five-up on wide screens;
            // without this every grid downloads full-size originals.
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            // The photo drifts in slightly on hover -- enough to feel alive
            // under the cursor without moving anything the eye is reading.
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <span className="transition-transform duration-500 group-hover:scale-110">
            ☕
          </span>
        )}
        {/* Top-left; the Hidden Gem and Trending chips hold the right, and the
            rank badge only appears on leaderboard grids where there is no
            open badge competing for the corner. */}
        <OpenBadge
          hours={spot.hours}
          initialState={spot.openState}
          className="absolute left-3 top-3"
          // A grid of cards is scanned, not read. "Closes in 40 min" is the
          // right fact on a listing page, where somebody is deciding; here it
          // would put six different sentences in six corners.
          showClosingSoon={false}
        />
        {typeof rank === "number" && (
          <span
            className={`absolute left-3 flex h-7 w-7 items-center justify-center rounded-full bg-navey-ink text-xs font-bold text-navey-yellow ${
              spot.openState === "unknown" ? "top-3" : "top-12"
            }`}
          >
            #{rank}
          </span>
        )}
        {spot.hidden_gem && (
          <span className="absolute right-3 top-3 rounded-full bg-navey-ink px-3 py-1 text-xs font-bold text-navey-yellow">
            Hidden Gem
          </span>
        )}
        {/* "What's new?" is the question people bring to a discovery site, and
            the answer was already in the table -- every listing has recorded
            when it was added since the day the table was created, and nothing
            ever said so. Yields the corner to Hidden Gem and Trending, which
            are editorial and rarer. */}
        {!spot.hidden_gem && !trending && isRecentlyAdded(spot.createdAt) && (
          <span className="absolute right-3 top-3 rounded-full bg-navey-yellow px-3 py-1 text-xs font-bold text-navey-ink">
            New
          </span>
        )}
        {trending && !spot.hidden_gem && (
          <span className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 text-xs font-bold text-navey-ink shadow-[0_4px_12px_rgba(20,18,11,0.12)]">
            Trending
          </span>
        )}
        {showSaveButton && (
          <SaveHeartButton spotId={spot.id} initialSaved={saved} />
        )}
      </div>
      <div className="flex flex-col gap-1.5 p-3 sm:gap-2 sm:p-4">
        <p className="font-heading text-sm font-bold sm:text-base">{spot.name}</p>
        <p className="text-xs text-navey-ink/70 sm:text-sm">
          {spot.city}
          {spot.price_range ? ` · ${spot.price_range}` : ""}
          {distanceKm !== null && (
            <span className="font-bold text-navey-ink">
              {" · "}
              {formatDistance(distanceKm)}
            </span>
          )}
        </p>
        <p className="text-[10px] uppercase tracking-wide text-navey-ink/50 sm:text-xs">
          {categoryLabel(spot.category)}
        </p>
        {/* Two practical facts at most, and only ones actually recorded. This
            is the line that answers "could I work here?" without opening the
            listing, which is what half the people scanning a grid of cafes in
            this country are trying to find out. */}
        {amenitySummary && (
          <p className="text-[10px] font-semibold text-navey-ink/60 sm:text-xs">
            {amenitySummary}
          </p>
        )}
        {showDescription && spot.description && (
          <p className="line-clamp-2 text-sm text-navey-ink/70">
            {spot.description}
          </p>
        )}
        {/* Three at most. The query hands these back one-per-kind in priority
            order, so the first three describe the place from three different
            angles rather than saying "relaxed" three ways. The full set lives
            on the listing's own page. */}
        {spot.tags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1.5 sm:gap-2">
            {spot.tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-navey-band px-2 py-0.5 text-[10px] font-semibold sm:px-3 sm:py-1 sm:text-xs"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
    </Link>
  );
}
