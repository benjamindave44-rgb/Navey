"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { SpotCard } from "@/components/SpotCard";
import type { SpotWithTags } from "@/lib/queries";

/**
 * A collection's spots, reordered in the browser.
 *
 * The page above was `force-dynamic` for one reason: it read `?sort=` to
 * decide the order, so every visit was a fresh server render. Reordering a
 * handful of spots is work a phone does instantly, and server time is the
 * allowance that took the site down on 8 December -- so the page is now built
 * once and this does the reordering.
 *
 * "Recommended" is the curator's own order, which is why it is the one that
 * shows rank numbers: positions mean something there and nothing in a list
 * sorted by save count.
 */
export function CollectionSpots({
  collectionId,
  spots,
  curatorName,
  createdAgo,
}: {
  collectionId: string;
  /** In the curator's order, as stored. */
  spots: SpotWithTags[];
  /**
   * The byline shares a row with the sort toggle, so it is rendered here
   * rather than left behind on the page -- splitting them would have moved
   * the toggle out of that row and changed the layout.
   */
  curatorName: string | null;
  createdAgo: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const mostSaved = searchParams.get("sort") === "most_saved";

  const ordered = useMemo(
    () => (mostSaved ? [...spots].sort((a, b) => b.saveCount - a.saveCount) : spots),
    [spots, mostSaved]
  );

  function show(sort: "recommended" | "most_saved") {
    router.push(
      sort === "most_saved"
        ? `/collections/${collectionId}?sort=most_saved`
        : `/collections/${collectionId}`,
      { scroll: false }
    );
  }

  return (
    <>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-navey-ink/60">
          Curated by {curatorName ?? "the Navey team"} · Created {createdAgo}
        </p>
        <div className="flex gap-2">
          <button
          type="button"
            onClick={() => show("recommended")}
            aria-pressed={!mostSaved}
            className={`rounded-full px-4 py-2 text-xs font-semibold ${
              !mostSaved ? "bg-navey-ink text-navey-yellow" : "bg-navey-band"
            }`}
          >
            Recommended
          </button>
          <button
            type="button"
            onClick={() => show("most_saved")}
            aria-pressed={mostSaved}
            className={`rounded-full px-4 py-2 text-xs font-semibold ${
              mostSaved ? "bg-navey-ink text-navey-yellow" : "bg-navey-band"
            }`}
          >
            Most Saved
          </button>
        </div>
      </div>

      {ordered.length === 0 ? (
        <p className="mt-10 text-sm text-navey-ink/60">
          No spots in this collection yet.
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-3">
          {ordered.map((spot, index) => (
            <SpotCard
              key={spot.id}
              spot={spot}
              rank={mostSaved ? undefined : index + 1}
              showSaveButton
              showDescription
            />
          ))}
        </div>
      )}
    </>
  );
}
