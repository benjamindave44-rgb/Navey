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
  const tags = (spot.tags ?? []).slice(0, 2);

  // A single haystack per card so the search box can match name, place,
  // description and tags without re-deriving it on every keystroke.
  const haystack = [spot.name, spot.city, spot.district, category, spot.description, ...(spot.tags ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  // The whole card is the link, the way it is on the live site -- a card you
  // can only act on by hitting a small line of text at the bottom feels like
  // a list, not a directory.
  return `
      <a class="card" href="${esc(directionsUrl(spot))}" target="_blank" rel="noopener noreferrer"
         data-city="${esc(spot.city)}" data-search="${esc(haystack)}">
        <div class="frame">
          <img src="${esc(spot.cover)}" alt="" loading="lazy" decoding="async">
          ${price ? `<span class="pill">${esc(price)}</span>` : ""}
        </div>
        <div class="body">
          <h2>${esc(spot.name)}</h2>
          <p class="meta">${esc(category)}${where ? ` · ${esc(where)}` : ""}</p>
          ${spot.description ? `<p class="blurb">${esc(spot.description)}</p>` : ""}
          ${tags.length ? `<ul class="tags">${tags.map((tag) => `<li>${esc(tag)}</li>`).join("")}</ul>` : ""}
          <span class="go">Directions →</span>
        </div>
      </a>`;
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
<meta name="theme-color" content="#ffde00">
<link rel="icon" href="navey-icon.png">
<meta property="og:title" content="Navey — Navigate Good Spots Nearby">
<meta property="og:description" content="${esc(`${spots.length} coffee shops and restaurants across the Philippines.`)}">
<meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  /* The live site's own tokens. Square corners on every photo surface are a
     deliberate choice there, not an oversight -- rounding them here is what
     made the first version of this page read as somebody else's template. */
  :root {
    --ink: #14120b;
    --paper: #faf5ec;
    --yellow: #ffde00;
    --band: #fdf2be;
    --card: #fff;
    --lift: 0 8px 24px rgba(20,18,11,0.08);
    --lift-hover: 0 16px 32px rgba(20,18,11,0.14);
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0; background: var(--paper); color: var(--ink);
    font-family: Manrope, system-ui, -apple-system, sans-serif;
    -webkit-text-size-adjust: 100%; -webkit-font-smoothing: antialiased;
  }
  h1, h2, .wordmark { font-family: Sora, system-ui, sans-serif; letter-spacing: -0.02em; }
  ::selection { background: var(--yellow); color: var(--ink); }

  /* --- header: the live site's, as closely as a static page can --- */
  .top {
    position: sticky; top: 0; z-index: 50;
    display: flex; align-items: center; gap: 10px;
    height: 68px; padding: 0 16px;
    background: var(--yellow); border-bottom: 1px solid rgba(0,0,0,0.05);
  }
  .top img { width: 40px; height: 40px; display: block; }
  .wordmark { font-size: 24px; font-weight: 800; }
  .ph { margin-left: auto; font-size: 11px; font-weight: 700; opacity: 0.55; letter-spacing: 0.04em; }
  @media (min-width: 768px) {
    .top { height: auto; padding: 14px 48px; gap: 16px; }
    .top img { width: 64px; height: 64px; }
    .wordmark { font-size: 38px; }
    .ph { font-size: 12px; }
  }

  /* --- intro --- */
  .intro { max-width: 1180px; margin: 0 auto; padding: 22px 16px 0; }
  .intro h1 { margin: 0; font-size: 24px; font-weight: 800; line-height: 1.2; }
  .intro p { margin: 7px 0 0; font-size: 14px; line-height: 1.5; opacity: 0.6; max-width: 46ch; }
  @media (min-width: 768px) {
    .intro { padding: 36px 48px 0; }
    .intro h1 { font-size: 36px; }
    /* Wider here so the line does not break after "get", which it did at
       46ch and read as a mistake rather than a measure. */
    .intro p { font-size: 15px; max-width: 70ch; }
  }

  /* --- controls --- */
  .controls { max-width: 1180px; margin: 0 auto; padding: 18px 16px 0; }
  @media (min-width: 768px) { .controls { padding: 26px 48px 0; } }
  /* Capped on wide screens: a search box running the full width of a 1280px
     page looks like an unstyled form, not a considered one. */
  .field { position: relative; max-width: 560px; }
  #q {
    width: 100%; padding: 13px 16px; font-size: 16px; font-family: inherit; font-weight: 500;
    border: 1px solid rgba(20,18,11,0.08); background: var(--card); color: var(--ink);
    box-shadow: var(--lift); outline: none;
  }
  #q::placeholder { color: rgba(20,18,11,0.38); font-weight: 400; }
  #q:focus { border-color: var(--ink); }
  .chips { display: flex; gap: 7px; overflow-x: auto; padding: 12px 0 2px; scrollbar-width: none; }
  .chips::-webkit-scrollbar { display: none; }
  .chip {
    flex: 0 0 auto; border: 1px solid rgba(20,18,11,0.08); cursor: pointer; font-family: inherit;
    padding: 8px 15px; font-size: 12.5px; font-weight: 700;
    background: var(--card); color: var(--ink); transition: background .15s, color .15s;
  }
  .chip:hover { background: var(--band); }
  .chip[aria-pressed="true"] { background: var(--ink); color: var(--yellow); border-color: var(--ink); }
  .tally { margin: 12px 0 0; font-size: 12px; font-weight: 700; opacity: 0.45; }

  /* --- grid --- */
  main { max-width: 1180px; margin: 0 auto; padding: 14px 16px 60px; }
  @media (min-width: 768px) { main { padding: 20px 48px 72px; } }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
  @media (min-width: 700px) { .grid { grid-template-columns: repeat(3, 1fr); gap: 20px; } }
  @media (min-width: 1040px) { .grid { grid-template-columns: repeat(4, 1fr); } }

  .card {
    display: flex; flex-direction: column; background: var(--card);
    box-shadow: var(--lift); overflow: hidden; text-decoration: none; color: inherit;
    transition: transform .3s, box-shadow .3s;
  }
  .card:hover { transform: translateY(-4px); box-shadow: var(--lift-hover); }
  .card:active { transform: scale(0.985); }
  .card[hidden] { display: none; }
  .frame { position: relative; aspect-ratio: 4 / 3; overflow: hidden; background: var(--band); }
  .frame img {
    position: absolute; inset: 0; width: 100%; height: 100%;
    object-fit: cover; transition: transform .5s; font-size: 0; color: transparent;
  }
  .card:hover .frame img { transform: scale(1.05); }
  .pill {
    position: absolute; right: 10px; top: 10px; background: var(--ink); color: var(--yellow);
    font-size: 10.5px; font-weight: 700; padding: 4px 9px; letter-spacing: 0.01em;
  }
  .body { padding: 11px 12px 13px; display: flex; flex-direction: column; gap: 3px; flex: 1; }
  .card h2 { margin: 0; font-size: 14.5px; font-weight: 700; line-height: 1.25; font-family: Sora, sans-serif; }
  .meta { margin: 1px 0 0; font-size: 11.5px; font-weight: 700; opacity: 0.5; }
  .blurb {
    margin: 6px 0 0; font-size: 12px; line-height: 1.45; opacity: 0.68;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .tags { list-style: none; display: flex; flex-wrap: wrap; gap: 4px; margin: 8px 0 0; padding: 0; }
  .tags li { background: var(--band); padding: 3px 8px; font-size: 10.5px; font-weight: 600; }
  .go {
    margin-top: auto; padding-top: 11px; font-size: 12px; font-weight: 700;
    color: var(--ink); text-decoration: none; opacity: 0.75;
  }
  .go:hover { opacity: 1; }

  #empty { text-align: center; padding: 52px 16px; opacity: 0.55; font-size: 14px; }
  #empty[hidden] { display: none; }

  /* --- footer --- */
  footer { background: var(--ink); color: #fffbe0; padding: 34px 16px 40px; text-align: center; }
  @media (min-width: 768px) { footer { padding: 44px 48px 52px; } }
  footer .f-mark { font-family: Sora, sans-serif; font-size: 20px; font-weight: 800; color: var(--yellow); margin: 0; }
  footer p { margin: 9px 0 0; font-size: 13px; line-height: 1.6; opacity: 0.78; }
  footer a { color: var(--yellow); font-weight: 600; }
</style>
</head>
<body>

<div class="top">
  <img src="navey-icon.png" alt="" width="40" height="40">
  <span class="wordmark">NAVEY</span>
  <span class="ph">PHILIPPINES</span>
</div>

<section class="intro">
  <h1>Coffee shops &amp; restaurants worth the trip</h1>
  <p>Hand-checked spots across ${cities.length} cities — search one, get directions, go.</p>
</section>

<div class="controls">
  <div class="field">
    <input id="q" type="search" placeholder="Search a spot, city or vibe…" autocomplete="off" aria-label="Search spots">
  </div>
  <div class="chips" role="group" aria-label="Filter by city">
    <button class="chip" type="button" data-city="" aria-pressed="true">All cities</button>
${cities.map((city) => `    <button class="chip" type="button" data-city="${esc(city)}" aria-pressed="false">${esc(city)}</button>`).join("\n")}
  </div>
  <p class="tally"><span id="shown">${spots.length}</span> spots</p>
</div>

<main>
  <div class="grid" id="grid">${spots.map(card).join("")}
  </div>
  <p id="empty" hidden>Nothing matches that. Try another word or city.</p>
</main>

<footer>
  <p class="f-mark">NAVEY</p>
  <p>Reviews, maps and saved lists arrive with the full site in January — <strong>navey.co</strong></p>
  <p>New spots weekly on <a href="https://instagram.com/navey.ph">@navey.ph</a></p>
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
