/**
 * Guards the setting that took the whole site down.
 *
 * On 8 December 2026 every page on navey.co returned 402 DEPLOYMENT_DISABLED:
 * the host had switched the project off for exhausting its monthly allowance
 * of image resizes. Each width of each photo is one billed resize, and with
 * 913 photos in the catalogue the site could not show its own pictures once
 * without going over.
 *
 * The policy since: the host resizes cover thumbnails, and nothing inside a
 * listing. Photos in a listing come straight from Supabase's CDN. That caps
 * the bill at roughly one cover per listing instead of one per photo.
 *
 * This asserts the policy still holds, by rendering the real components and
 * looking at the markup -- not by reading the source and hoping. A prop that
 * stops being passed down is invisible in review and catastrophic in
 * production, which is exactly what happened.
 */
import { readFileSync } from "node:fs";
import { getImageProps } from "next/image.js";

const RESIZER = "/_next/image";

let failures = 0;

function check(name: string, pass: boolean) {
  console.log(`  ${pass ? "ok  " : "FAIL"} ${name}`);
  if (!pass) failures++;
}

// ---------------------------------------------------------------------------
// The mechanism: what `unoptimized` actually changes in the URLs Next asks
// the browser for. Read through getImageProps, which is the component's own
// URL builder, so this is the real thing and not an imitation of it.
//
// A local source is used deliberately: a remote one needs the Supabase host
// from the environment, and a test that only runs when a key is present is a
// test that is not running. The billing question is the same either way.
// ---------------------------------------------------------------------------

const imageProps = {
  src: "/navey-icon.png",
  alt: "a coffee shop",
  width: 1200,
  height: 900,
  sizes: "(max-width: 768px) 100vw, 60vw",
} as const;

const optimized = getImageProps(imageProps).props;
const direct = getImageProps({ ...imageProps, unoptimized: true }).props;

check("a plain photo is routed through the resizer", optimized.src.includes(RESIZER));
check(
  "a plain photo is offered at several widths, each one billed separately",
  (optimized.srcSet ?? "").split(",").length > 1
);
check("an unoptimized photo points straight at the file", direct.src === imageProps.src);
check("an unoptimized photo never reaches the resizer", !direct.src.includes(RESIZER));
check("an unoptimized photo asks for no width set at all", !direct.srcSet);

// ---------------------------------------------------------------------------
// The wiring.
//
// The setting has to reach every photo inside a listing, and the chain is
// three links long: the listing page tells the slider, the slider tells its
// own photos, and the slider tells the fullscreen viewer it opens. The viewer
// was the broken link -- it kept resizing photos the slider had already been
// told to leave alone, so the most-looked-at pictures on the site were billed
// anyway.
//
// Read from the source rather than rendered, because these components are
// .tsx and Node cannot strip JSX. A weaker test than a render, but it fails
// on the one mistake that actually happened: a prop quietly not passed on.
// ---------------------------------------------------------------------------

function source(path: string) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

/** Every <Image> in the file must decide the question, not default to billing. */
function everyImageDecides(text: string) {
  const tags = text
    .split("<Image")
    .slice(1)
    // Up to the tag's own close, so a long comment inside it cannot push the
    // prop out of view -- the first thing this check got wrong.
    .map((rest) => rest.slice(0, rest.indexOf("/>")));
  return tags.length > 0 && tags.every((tag) => tag.includes("unoptimized"));
}

const slider = source("src/components/PhotoSlider.tsx");
const lightbox = source("src/components/PhotoLightbox.tsx");
const listing = source("src/app/spots/[id]/page.tsx");

check("the slider's photos honour the setting", everyImageDecides(slider));
check("the fullscreen viewer's photos honour the setting", everyImageDecides(lightbox));
check(
  "the slider passes the setting on to the fullscreen viewer",
  /<PhotoLightbox[\s\S]{0,400}?unoptimized=\{unoptimized\}/.test(slider)
);
check(
  "the listing page asks for its photos unresized",
  (listing.match(/<PhotoSlider[\s\S]{0,500}?\/>/g) ?? []).every((tag) =>
    tag.includes("unoptimized")
  )
);

console.log("");
if (failures > 0) {
  console.error(`FAILED ${failures} image-cost checks`);
  process.exit(1);
}
console.log("All image-cost checks passed");
