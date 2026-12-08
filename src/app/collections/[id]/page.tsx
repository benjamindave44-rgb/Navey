import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Suspense } from "react";
import { CollectionSpots } from "@/components/CollectionSpots";
import { getCollectionDetail, getCollections, getOtherCollections } from "@/lib/queries";
import { timeAgo } from "@/lib/time";

/**
 * Built once a week instead of on every request.
 *
 * It was `force-dynamic` for one reason: it read `?sort=` from the URL, so
 * each of the two orderings was a separate server render. Server time is the
 * allowance that switched the site off on 8 December, and reordering a
 * handful of spots is work the browser does instantly -- so the ordering
 * moved to CollectionSpots and the page became cacheable.
 */
export const revalidate = 604800;

/** Without this the route stays render-on-demand whatever revalidate says. */
export async function generateStaticParams() {
  const collections = await getCollections();
  return collections.map((collection) => ({ id: collection.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const collection = await getCollectionDetail(id);
  if (!collection) return { title: "Collection not found" };

  const description =
    collection.description ??
    `${collection.spots.length} spot${
      collection.spots.length === 1 ? "" : "s"
    } curated by Navey. ${collection.title}.`;
  const photo = collection.coverPhotos[0]?.url;

  return {
    title: collection.title,
    description,
    alternates: { canonical: `/collections/${collection.id}` },
    openGraph: {
      title: collection.title,
      description,
      type: "website",
      images: photo ? [{ url: photo }] : undefined,
    },
  };
}

export default async function CollectionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Always the curator's order. The other ordering is a reshuffle of these
  // same spots and is done in the browser.
  const collection = await getCollectionDetail(id, "recommended");
  if (!collection) notFound();

  const [otherCollections] = await Promise.all([
    getOtherCollections(collection.id, 4),
  ]);
  const createdAgo = timeAgo(collection.createdAt);

  return (
    <>
      <Header />
      <main id="main" className="flex-1">
        <div className="mx-auto max-w-6xl px-6 py-6 md:px-12">
          <nav className="flex items-center gap-2 text-xs font-semibold text-navey-ink/50">
            <Link href="/" className="hover:opacity-60">
              Home
            </Link>
            <span aria-hidden>/</span>
            <span>Collections</span>
            <span aria-hidden>/</span>
            <span className="text-navey-ink">{collection.title}</span>
          </nav>

          <div className="relative mt-4 flex h-[280px] flex-col justify-end overflow-hidden rounded-[28px] bg-navey-band p-6 md:h-[400px] md:p-10">
            {collection.coverPhotos[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={collection.coverPhotos[0].url}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-7xl">
                🗺️
              </span>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent" />
            <div className="relative flex flex-col gap-2">
              <span className="w-fit rounded-full bg-white px-3 py-1 text-xs font-bold text-navey-ink">
                {collection.spots.length} spot
                {collection.spots.length === 1 ? "" : "s"}
              </span>
              <h1 className="font-heading text-3xl font-extrabold text-white [text-shadow:0_2px_8px_rgba(0,0,0,0.4)] md:text-4xl">
                {collection.title}
              </h1>
              {collection.description && (
                <p className="line-clamp-2 max-w-lg text-sm text-white/90">
                  {collection.description}
                </p>
              )}
            </div>
          </div>

          {/* Required around a client component that reads the query string,
              or a static build fails outright. Everything above is in the
              HTML a crawler and a visitor see immediately. */}
          <Suspense fallback={<p className="mt-6 text-sm text-navey-ink/60">Loading spots…</p>}>
            <CollectionSpots
              collectionId={collection.id}
              spots={collection.spots}
              curatorName={collection.curatorName}
              createdAgo={createdAgo}
            />
          </Suspense>

          {otherCollections.length > 0 && (
            <section className="mt-16 border-t border-black/5 pt-10">
              <h2 className="mb-6 font-heading text-2xl font-extrabold">
                More Collections
              </h2>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {otherCollections.map((other) => (
                  <Link
                    key={other.id}
                    href={`/collections/${other.id}`}
                    className="navey-arch-card group flex flex-col overflow-hidden bg-white shadow-[0_8px_24px_rgba(20,18,11,0.08)] transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_16px_32px_rgba(20,18,11,0.14)] active:scale-[0.98]"
                  >
                    <div className="relative flex aspect-[4/3] items-center justify-center bg-navey-band text-4xl">
                      <span className="transition-transform duration-500 group-hover:scale-110">
                        🗺️
                      </span>
                      <span className="absolute bottom-3 left-3 rounded-full bg-navey-ink px-3 py-1 text-xs font-bold text-navey-yellow">
                        {other.spotCount} spots
                      </span>
                    </div>
                    <div className="flex flex-col gap-1 p-4">
                      <p className="font-heading font-bold">{other.title}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
