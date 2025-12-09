// scripts/fetchWorldClubs.mjs
import fs from "fs";
import path from "path";
import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config({ path: path.join(process.cwd(), ".env") });

const API_KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_KEY;
const GOOGLE_API_BASE = "https://places.googleapis.com/v1";
const PLACE_FIELDS = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.shortFormattedAddress",
  "places.location",
  "places.googleMapsUri",
  "places.websiteUri",
  "places.rating",
  "places.userRatingCount",
  "places.internationalPhoneNumber",
  "places.primaryType",
  "places.types",
].join(",");
const REQUEST_DELAY_MS = 200;

if (!API_KEY) {
  console.error("❌ Aucun EXPO_PUBLIC_GOOGLE_PLACES_KEY trouvé dans .env");
  process.exit(1);
}

// ----------------------------------
// 🔍 Mots-clés pour trouver des clubs
// ----------------------------------
const KEYWORDS = [
  "nightclub",
  "night club",
  "discotheque",
  "club",
  "dance club",
  "after club",
  "dj",
  "hip hop club",
  "electro club",
  "latin club",
];

// ----------------------------------
// Génère plusieurs points autour d'une ville
// ----------------------------------
function generateScanPoints(lat, lng) {
  const offset = 0.03;
  return [
    [lat, lng],
    [lat + offset, lng],
    [lat - offset, lng],
    [lat, lng + offset],
    [lat, lng - offset],
    [lat + offset, lng + offset],
    [lat - offset, lng - offset],
  ];
}

function escapeNonAscii(str) {
  return str.replace(/[\u007F-\uFFFF]/g, (ch) =>
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function googlePlacesRequest(endpoint, body, label) {
  try {
    const res = await fetch(`${GOOGLE_API_BASE}/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": API_KEY,
        "X-Goog-FieldMask": PLACE_FIELDS,
      },
      body: JSON.stringify(body),
    });

    const payload = await res.json();

    if (!res.ok) {
      console.error(`❌ ${label} → HTTP ${res.status}`);
      if (payload.error?.message) {
        console.error(`   ↳ ${payload.error.message}`);
      }
      if (payload.error?.details) {
        console.error(`   ↳ details: ${JSON.stringify(payload.error.details)}`);
      }
      return [];
    }

    if (payload.warning) {
      console.warn(`⚠️  ${label} → ${payload.warning}`);
    }

    const places = payload.places || [];
    console.log(` → ${places.length} résultats`);

    await sleep(REQUEST_DELAY_MS);
    return places;
  } catch (err) {
    console.error(`💥 ${label} → ${err.message}`);
    return [];
  }
}

// ----------------------------------
// TEXT SEARCH (Places API v1)
// ----------------------------------
async function fetchTextSearch(query) {
  return googlePlacesRequest(
    "places:searchText",
    {
      textQuery: query,
      languageCode: "en",
    },
    `TextSearch "${query}"`
  );
}

// ----------------------------------
// NEARBY SEARCH (Places API v1)
// ----------------------------------
async function fetchNearby(lat, lng) {
  return googlePlacesRequest(
    "places:searchNearby",
    {
      languageCode: "en",
      locationRestriction: {
        circle: {
          center: { latitude: lat, longitude: lng },
          radius: 6000,
        },
      },
      includedTypes: ["night_club"],
      rankPreference: "DISTANCE",
    },
    `Nearby night_club @ ${lat},${lng}`
  );
}

// ----------------------------------
// SCAN D'UNE VILLE
// ----------------------------------
async function scanCity(city) {
  const { name, lat, lng } = city;

  console.log(`\n🌍 SCANNING CITY: ${name}`);

  let results = [];

  // TEXT SEARCH
  for (const kw of KEYWORDS) {
    const q = `${kw} ${name}`;
    console.log(`🔎 TextSearch: "${q}"`);
    const r = await fetchTextSearch(q);
    results.push(...r);
  }

  // NEARBY SEARCH MULTIPOINTS
  for (const [pLat, pLng] of generateScanPoints(lat, lng)) {
    const label = `📍 Nearby night_club @ ${pLat}, ${pLng}`;
    console.log(label);
    const r = await fetchNearby(pLat, pLng);
    results.push(...r);
  }

  return results;
}

// ----------------------------------
// MAIN → UN SEUL FICHIER all.json
// ----------------------------------
async function main() {
  const citiesPath = path.join("data", "worldCities.json");
  const outputPath = path.join("data", "clubs", "all.json");

  const cities = JSON.parse(fs.readFileSync(citiesPath, "utf-8")).cities;

  let all = [];

  for (const city of cities) {
    const cityResults = await scanCity(city);
    all.push(...cityResults);
  }

  // DÉDOUBLONNAGE PAR place_id
  const unique = Object.values(
    all.reduce((acc, place) => {
      const placeId = place.id;
      if (!placeId) return acc;
      acc[placeId] = place;
      return acc;
    }, {})
  );

  console.log(`\n🎉 TOTAL UNIQUE CLUBS FOUND: ${unique.length}`);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const json = JSON.stringify(unique, null, 2);
  fs.writeFileSync(outputPath, escapeNonAscii(json), "utf-8");

  console.log(`💾 SAVED → ${outputPath}`);
}

main();
