#!/usr/bin/env node
/**
 * Builds docs/index.html -- a standing, self-contained copy of the directory.
 *
 * Why this exists: on 8 December the host switched navey.co off for a month
 * for exhausting its free allowance, and the link in the Navey Instagram bio
 * pointed at an error page. This page is what that link points at instead
 * until the site comes back.
 *
 * It is deliberately the dullest possible thing: one HTML file, no server, no
 * framework, no build step, no database at run time. GitHub Pages serves it
 * free, so it cannot run out of anything and cannot take anything else down
 * with it. Photos come straight from Supabase's CDN, which is already paid
 * for and is not the account that ran out.
 *
 * The listings are a snapshot in scripts/preview-data.json rather than a live
 * read, because a static page has nowhere to read from. Re-snapshot and
 * re-run this if it needs refreshing:
 *   node scripts/make-preview.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";

const CATEGORY_LABELS = {
  coffee_shop: "Coffee Shop",
  restaurant: "Restaurant",
  bakery: "Bakery & Pastries",
  milk_tea: "Milk Tea & Boba",
  bar: "Bar & Cocktails",
  dessert: "Dessert & Ice Cream",
  both: "Coffee Shop & Restaurant",
};

const PRICE_LABELS = { P: "₱", PP: "₱₱", PPP: "₱₱₱" };

/** Everything below comes from listings people typed, so nothing is trusted
 *  into the page unescaped -- including into attributes. */
function esc(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const spots = JSON.parse(readFileSync(new URL("./preview-data.json", import.meta.url), "utf8"));

const cities = [...new Set(spots.map((spot) => spot.city))].sort((a, b) => {
  const count = (city) => spots.filter((spot) => spot.city === city).length;
  return count(b) - count(a) || a.localeCompare(b);
});

/** Name and address, never coordinates: a pin that is merely close sends
 *  people to the wrong door. Same rule the real listing page follows. */
function directionsUrl(spot) {
  const query = [spot.name, spot.address, spot.city, "Philippines"].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function card(spot) {
  const category = CATEGORY_LABELS[spot.category] ?? "Spot";
  const price = PRICE_LABELS[spot.price_range] ?? "";
  const where = [spot.district, spot.city].filter(Boolean).join(", ");
  const tags = (spot.tags ?? []).slice(0, 3);

  // A single haystack per card so the search box can match name, place,
  // description and tags without re-deriving it on every keystroke.
  const haystack = [spot.name, spot.city, spot.district, category, spot.description, ...(spot.tags ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return `
      <article class="card" data-city="${esc(spot.city)}" data-search="${esc(haystack)}">
        <img class="shot" src="${esc(spot.cover)}" alt="${esc(spot.name)}" loading="lazy" decoding="async" width="400" height="300">
        <div class="body">
          <h2>${esc(spot.name)}</h2>
          <p class="meta">${esc(category)}${price ? ` · ${esc(price)}` : ""}</p>
          <p class="where">${esc(where)}</p>
          ${spot.description ? `<p class="blurb">${esc(spot.description)}</p>` : ""}
          ${tags.length ? `<ul class="tags">${tags.map((tag) => `<li>${esc(tag)}</li>`).join("")}</ul>` : ""}
          <a class="go" href="${esc(directionsUrl(spot))}" target="_blank" rel="noopener noreferrer">Directions →</a>
        </div>
      </article>`;
}

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Navey — Coffee Shops &amp; Restaurants in the Philippines</title>
<meta name="description" content="${esc(
  `${spots.length} coffee shops and restaurants across ${cities.length} cities in the Philippines. Navigate good spots nearby.`
)}">
<meta name="robots" content="noindex">
<meta property="og:title" content="Navey — Navigate Good Spots Nearby">
<meta property="og:description" content="${esc(`${spots.length} coffee shops and restaurants across the Philippines.`)}">
<meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;800&family=Manrope:wght@400;600;700&display=swap" rel="stylesheet">
<style>
  :root {
    --ink: #14120b;
    --paper: #faf5ec;
    --yellow: #ffde00;
    --band: #fdf2be;
    --card: #ffffff;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font-family: Manrope, system-ui, -apple-system, sans-serif;
    -webkit-text-size-adjust: 100%;
  }
  h1, h2, .brand { font-family: Sora, system-ui, sans-serif; }

  .notice {
    background: var(--ink);
    color: var(--yellow);
    padding: 10px 14px;
    font-size: 13px;
    font-weight: 600;
    text-align: center;
    line-height: 1.45;
  }
  .notice span { color: #fff8c2; font-weight: 400; display: block; margin-top: 2px; font-size: 12px; }

  /* Deliberately tight. Somebody arriving from an Instagram bio should see a
     coffee shop without scrolling, not a masthead. */
  header { padding: 18px 16px 4px; text-align: center; }
  .brand { font-size: 29px; font-weight: 800; letter-spacing: -0.02em; margin: 0; }
  .tagline { margin: 3px 0 0; font-size: 14px; opacity: 0.65; }
  .count { margin: 9px 0 0; font-size: 12px; font-weight: 700; opacity: 0.5; }

  .controls { padding: 12px 16px 4px; max-width: 1100px; margin: 0 auto; }
  #q {
    width: 100%; padding: 13px 16px; font-size: 16px; font-family: inherit;
    border: none; border-radius: 999px; background: var(--card); color: var(--ink);
    box-shadow: 0 8px 24px rgba(20,18,11,0.08); outline: none;
  }
  .chips { display: flex; gap: 8px; overflow-x: auto; padding: 14px 2px 4px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chip {
    flex: 0 0 auto; border: none; cursor: pointer; font-family: inherit;
    padding: 9px 16px; border-radius: 999px; font-size: 13px; font-weight: 700;
    background: var(--card); color: var(--ink); box-shadow: 0 4px 12px rgba(20,18,11,0.06);
  }
  .chip[aria-pressed="true"] { background: var(--ink); color: var(--yellow); }

  main { max-width: 1100px; margin: 0 auto; padding: 10px 16px 56px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  @media (min-width: 720px) { .grid { grid-template-columns: repeat(3, 1fr); gap: 20px; } }
  @media (min-width: 1000px) { .grid { grid-template-columns: repeat(4, 1fr); } }

  .card {
    background: var(--card); border-radius: 20px; overflow: hidden;
    box-shadow: 0 8px 24px rgba(20,18,11,0.07); display: flex; flex-direction: column;
  }
  .card[hidden] { display: none; }
  .shot { width: 100%; aspect-ratio: 4 / 3; object-fit: cover; display: block; background: var(--band); }
  .body { padding: 12px 13px 14px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
  .card h2 { margin: 0; font-size: 15px; font-weight: 700; line-height: 1.25; }
  .meta { margin: 0; font-size: 12px; font-weight: 700; opacity: 0.55; }
  .where { margin: 0; font-size: 12px; opacity: 0.5; }
  .blurb { margin: 4px 0 0; font-size: 12.5px; line-height: 1.45; opacity: 0.75; }
  .tags { list-style: none; display: flex; flex-wrap: wrap; gap: 5px; margin: 7px 0 0; padding: 0; }
  .tags li { background: var(--band); border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 600; }
  .go {
    margin-top: auto; padding-top: 10px; font-size: 12.5px; font-weight: 700;
    color: var(--ink); text-decoration: none;
  }
  .go:hover { opacity: 0.6; }

  #empty { text-align: center; padding: 48px 16px; opacity: 0.6; font-size: 14px; }
  #empty[hidden] { display: none; }

  footer {
    background: var(--ink); color: #fff8c2; text-align: center;
    padding: 30px 16px 36px; font-size: 13px; line-height: 1.6;
  }
  footer a { color: var(--yellow); }
</style>
</head>
<body>

<div class="notice">
  Navey is having a quiet month — the full site is back in January.
  <span>This is a preview of every spot on it. Search and directions work.</span>
</div>

<header>
  <h1 class="brand">Navey</h1>
  <p class="tagline">Navigate good spots nearby</p>
  <p class="count"><span id="shown">${spots.length}</span> spots · ${cities.length} cities · Philippines</p>
</header>

<div class="controls">
  <input id="q" type="search" placeholder="Search a spot, city or vibe…" autocomplete="off" aria-label="Search spots">
  <div class="chips" role="group" aria-label="Filter by city">
    <button class="chip" type="button" data-city="" aria-pressed="true">All cities</button>
${cities.map((city) => `    <button class="chip" type="button" data-city="${esc(city)}" aria-pressed="false">${esc(city)}</button>`).join("\n")}
  </div>
</div>

<main>
  <div class="grid" id="grid">${spots.map(card).join("")}
  </div>
  <p id="empty" hidden>No spots match that. Try a different word or city.</p>
</main>

<footer>
  <p style="margin:0 0 6px"><strong>Navey</strong> — the full directory returns in January at navey.co</p>
  <p style="margin:0;opacity:0.7">Follow <a href="https://instagram.com/navey.ph">@navey.ph</a> for new spots</p>
</footer>

<script>
  // Everything is already in the page; this only hides and shows. No network,
  // no framework, nothing that can fail and leave a blank screen.
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
  var chips = Array.prototype.slice.call(document.querySelectorAll('.chip'));
  var box = document.getElementById('q');
  var empty = document.getElementById('empty');
  var shownCount = document.getElementById('shown');
  var city = '';

  function apply() {
    var term = box.value.trim().toLowerCase();
    var shown = 0;
    cards.forEach(function (card) {
      var ok =
        (!city || card.getAttribute('data-city') === city) &&
        (!term || card.getAttribute('data-search').indexOf(term) !== -1);
      card.hidden = !ok;
      if (ok) shown++;
    });
    empty.hidden = shown > 0;
    shownCount.textContent = shown;
  }

  box.addEventListener('input', apply);
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      city = chip.getAttribute('data-city');
      chips.forEach(function (other) {
        other.setAttribute('aria-pressed', other === chip ? 'true' : 'false');
      });
      apply();
    });
  });
</script>

</body>
</html>
`;

writeFileSync(new URL("../docs/index.html", import.meta.url), html);
console.log(`docs/index.html — ${spots.length} spots, ${cities.length} cities, ${Math.round(html.length / 1024)} KB`);
