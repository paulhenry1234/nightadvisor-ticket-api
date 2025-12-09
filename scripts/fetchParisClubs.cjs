// scripts/fetchAllCitiesClubs.mjs
// ---------------------------------------------------------
// Génère / met à jour data/clubs/*.json pour toutes tes villes
// en utilisant Google Places API (New) — places:searchText
// ---------------------------------------------------------

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// ====== 1. CONFIG GLOBALE =================================

// ⚠️ Mets TA clé Google Places (New) ici :
const API_KEY = "YOUR_API_KEY_HERE"; // <== remplace par ta clé

if (!API_KEY || API_KEY === "YOUR_API_KEY_HERE") {
  console.error("❌ ERREUR : Mets ta vraie clé Google dans API_KEY en haut du fichier.");
  process.exit(1);
}

// Récupérer __dirname en ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT_DIR = path.join(__dirname, "..");
const DATA_DIR = path.join(ROOT_DIR, "data", "clubs");

// Villes que tu as dans data/clubs (d’après ton screenshot)
const CITIES = [
  { slug: "paris",       label: "Paris France",              queryName: "Paris",          languageCode: "fr", regionCode: "FR" },
  { slug: "london",      label: "London United Kingdom",     queryName: "London",         languageCode: "en", regionCode: "GB" },
  { slug: "berlin",      label: "Berlin Germany",            queryName: "Berlin",         languageCode: "de", regionCode: "DE" },
  { slug: "amsterdam",   label: "Amsterdam Netherlands",     queryName: "Amsterdam",      languageCode: "en", regionCode: "NL" },
  { slug: "madrid",      label: "Madrid Spain",              queryName: "Madrid",         languageCode: "es", regionCode: "ES" },
  { slug: "buenosaires", label: "Buenos Aires Argentina",    queryName: "Buenos Aires",   languageCode: "es", regionCode: "AR" },
  { slug: "rome",        label: "Rome Italy",                queryName: "Rome",           languageCode: "it", regionCode: "IT" },
  { slug: "milan",       label: "Milan Italy",               queryName: "Milan",          languageCode: "it", regionCode: "IT" },
  { slug: "lisbon",      label: "Lisbon Portugal",           queryName: "Lisbon",         languageCode: "pt", regionCode: "PT" },
  { slug: "ibiza",       label: "Ibiza Spain",               queryName: "Ibiza",          languageCode: "es", regionCode: "ES" },
  { slug: "dubai",       label: "Dubai United Arab Emirates",queryName: "Dubai",          languageCode: "en", regionCode: "AE" },
  { slug: "miami",       label: "Miami Florida",             queryName: "Miami",          languageCode: "en", regionCode: "US" },
  { slug: "losangeles",  label: "Los Angeles California",    queryName: "Los Angeles",    languageCode: "en", regionCode: "US" },
  { slug: "nyc",         label: "New York City",             queryName: "New York",       languageCode: "en", regionCode: "US" },
  { slug: "montreal",    label: "Montreal Canada",           queryName: "Montreal",       languageCode: "fr", regionCode: "CA" },
  { slug: "seoul",       label: "Seoul South Korea",         queryName: "Seoul",          languageCode: "en", regionCode: "KR" },
  { slug: "singapore",   label: "Singapore",                 queryName: "Singapore",      languageCode: "en", regionCode: "SG" },
  { slug: "tokyo",       label: "Tokyo Japan",               queryName: "Tokyo",          languageCode: "en", regionCode: "JP" },
];

// Patterns de requêtes (on remplace {city} ou {full})
const QUERY_PATTERNS = [
  "nightclub in {full}",
  "club in {full}",
  "discotheque in {full}",
  "bar dancing in {full}",
  "nightlife in {city}",
  "late night bar in {city}",
  "dance club in {city}",

  // variations plus “locales”
  "boîte de nuit {city}",
  "club {city}",
  "soirée club {city}",
  "disco {city}",
  "discoteca {city}",
  "bar de nuit {city}",
  "after club {city}",
  "{city} nightclub",
  "{city} night club",
];

// Génère les queries pour une ville
function buildQueries(city) {
  return QUERY_PATTERNS.map((pattern) =>
    pattern
      .replace("{city}", city.queryName)
      .replace("{full}", city.label)
  );
}

// =========================================================
// 2. FONCTION D’APPEL À GOOGLE PLACES (New)
// =========================================================

async function searchPlaces(textQuery, languageCode, regionCode) {
  const url = "https://places.googleapis.com/v1/places:searchText";

  const body = {
    textQuery,
    pageSize: 20, // max par requête
    languageCode,
    regionCode,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": API_KEY,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.location," +
        "places.formattedAddress,places.rating,places.userRatingCount," +
        "places.photos,places.types,places.googleMapsUri",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`❌ Google Places API error status: ${res.status}`);
    console.error(text);
    return [];
  }

  const data = await res.json();
  const places = data.places ?? [];

  return places.map((p) => {
    const firstPhoto = (p.photos && p.photos[0]) || null;

    return {
      id: p.id,
      name: p.displayName?.text ?? "Unknown",
      address: p.formattedAddress ?? "",
      lat: p.location?.latitude ?? 0,
      lng: p.location?.longitude ?? 0,
      rating: p.rating ?? null,
      user_ratings_total: p.userRatingCount ?? 0,
      google_place_id: p.id,
      photo_reference: firstPhoto?.name ?? null,
      types: p.types ?? [],
      google_maps_uri: p.googleMapsUri ?? null,
    };
  });
}

// =========================================================
// 3. MERGE AVEC LES JSON EXISTANTS (tags, etc.)
// =========================================================

function loadExistingCityClubs(slug) {
  const filePath = path.join(DATA_DIR, `${slug}.json`);
  if (!fs.existsSync(filePath)) {
    return { list: [], byName: new Map(), byAddress: new Map() };
  }

  const raw = fs.readFileSync(filePath, "utf-8");
  let json;
  try {
    json = JSON.parse(raw);
  } catch (e) {
    console.warn(`⚠️ Impossible de parser ${filePath}, je repars de zéro.`);
    return { list: [], byName: new Map(), byAddress: new Map() };
  }

  const list = json.clubs ?? [];
  const byName = new Map();
  const byAddress = new Map();

  for (const c of list) {
    const nameKey = (c.name || "").toLowerCase();
    const addrKey = (c.address || "").toLowerCase();
    if (nameKey) byName.set(nameKey, c);
    if (addrKey) byAddress.set(addrKey, c);
  }

  return { list, byName, byAddress };
}

function mergeClubs(googleClubs, existing) {
  const merged = [];

  for (const g of googleClubs) {
    const nameKey = (g.name || "").toLowerCase();
    const addrKey = (g.address || "").toLowerCase();

    let ex =
      existing.byName.get(nameKey) ||
      existing.byAddress.get(addrKey) ||
      null;

    merged.push({
      id: ex?.id ?? g.id,
      name: g.name,
      address: g.address,
      lat: g.lat,
      lng: g.lng,
      rating: g.rating,
      user_ratings_total: g.user_ratings_total,
      google_place_id: g.google_place_id,
      photo_reference: g.photo_reference ?? ex?.photo_reference ?? null,
      types: g.types ?? ex?.types ?? [],
      google_maps_uri: g.google_maps_uri ?? ex?.google_maps_uri ?? null,
      tags: ex?.tags ?? undefined, // on garde tes tags si présents
    });
  }

  // On rajoute les anciens clubs non trouvés par Google
  for (const ex of existing.list) {
    const key = `${(ex.google_place_id || ex.id || "").toLowerCase()}|${(ex.address || "").toLowerCase()}`;
    const already = merged.find(
      (c) =>
        (c.google_place_id || c.id || "").toLowerCase() === (ex.google_place_id || ex.id || "").toLowerCase() &&
        (c.address || "").toLowerCase() === (ex.address || "").toLowerCase()
    );
    if (!already) {
      merged.push(ex);
    }
  }

  // 🔁 Dé-doublonnage agressif (id + address)
  const byKey = new Map();
  for (const c of merged) {
    const key =
      `${(c.google_place_id || c.id || "").toLowerCase()}|` +
      `${(c.name || "").toLowerCase()}|` +
      `${(c.address || "").toLowerCase()}`;
    if (!byKey.has(key)) {
      byKey.set(key, c);
    }
  }

  const unique = Array.from(byKey.values());

  // Tri : d'abord ceux avec le plus de reviews
  unique.sort((a, b) => (b.user_ratings_total || 0) - (a.user_ratings_total || 0));

  return unique;
}

// =========================================================
// 4. PIPELINE POUR UNE VILLE
// =========================================================

async function processCity(city) {
  console.log(`\n🌃 Ville : ${city.label} (${city.slug})`);

  const queries = buildQueries(city);

  let all = [];
  for (const q of queries) {
    console.log(`  🔍 Searching: "${q}"`);
    const res = await searchPlaces(q, city.languageCode, city.regionCode);
    all.push(...res);
  }

  // Dé-doublonne par id Google au niveau brut
  const byId = new Map();
  for (const p of all) {
    const key = (p.google_place_id || p.id || "").toLowerCase();
    if (!byId.has(key)) byId.set(key, p);
  }
  const uniqueGoogle = Array.from(byId.values());
  console.log(`  ✅ Candidats Google uniques: ${uniqueGoogle.length}`);

  // Merge avec le JSON existant
  const existing = loadExistingCityClubs(city.slug);
  const merged = mergeClubs(uniqueGoogle, existing);

  // Sauvegarde dans data/clubs/<slug>.json
  const outPath = path.join(DATA_DIR, `${city.slug}.json`);
  const json = { clubs: merged };
  fs.writeFileSync(outPath, JSON.stringify(json, null, 2), "utf-8");

  console.log(`  💾 Saved to ${outPath} (total clubs: ${merged.length})`);
}

// =========================================================
// 5. MAIN
// =========================================================

async function main() {
  console.log("🚀 Fetch clubs for all cities…");

  for (const city of CITIES) {
    const expectedPath = path.join(DATA_DIR, `${city.slug}.json`);
    if (!fs.existsSync(expectedPath)) {
      console.log(`\n⏭️  Skip ${city.slug} (pas de fichier ${city.slug}.json dans data/clubs)`);
      continue;
    }

    try {
      await processCity(city);
    } catch (e) {
      console.error(`❌ Erreur pour ${city.slug}:`, e);
    }
  }

  console.log("\n✅ Terminé pour toutes les villes !");
}

main().catch((e) => {
  console.error("❌ Fatal error:", e);
  process.exit(1);
});
