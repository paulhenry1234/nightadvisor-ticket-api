// scripts/fetchAllCitiesClubs.mjs
import fs from "fs";
import fetch from "node-fetch";
import path from "path";

// ----------------------------------
// 🔑 GOOGLE PLACES API (NEW)
// ----------------------------------
const API_KEY = "AIzaSyDAeL0UqWV66uhUrp__TWnmyKz6okGOGo4";

// ----------------------------------
// 🌍 Coordonnées fallback par ville
// (SEULEMENT ajout des villes manquantes)
// ----------------------------------
const CITY_COORDS = {
  paris: { lat: 48.8566, lng: 2.3522 },
  rome: { lat: 41.9028, lng: 12.4964 },
  seoul: { lat: 37.5665, lng: 126.978 },
  singapore: { lat: 1.3521, lng: 103.8198 },
  tokyo: { lat: 35.6895, lng: 139.6917 },
  miami: { lat: 25.7617, lng: -80.1918 },
  nyc: { lat: 40.7128, lng: -74.006 },
  berlin: { lat: 52.52, lng: 13.405 },
  london: { lat: 51.5074, lng: -0.1278 },
  dubai: { lat: 25.2048, lng: 55.2708 },

  // ⭐️ AJOUTS UNIQUEMENT POUR LES VILLES QUI NE MARCHAIENT PAS
  ibiza: { lat: 38.9067, lng: 1.4206 },
  losangeles: { lat: 34.0522, lng: -118.2437 },
  amsterdam: { lat: 52.3676, lng: 4.9041 },
  milan: { lat: 45.4642, lng: 9.1900 },
  madrid: { lat: 40.4168, lng: -3.7038 },
  montreal: { lat: 45.5017, lng: -73.5673 },
  buenosaires: { lat: -34.6037, lng: -58.3816 },
  lisbon: { lat: 38.7223, lng: -9.1393 },
};

// ----------------------------------
const KEYWORDS = [
  "nightclub",
  "night club",
  "discotheque",
  "club",
  "bar dansant",
  "dance club",
  "after club",
  "live music",
  "dj set",
  "underground club",
  "hip hop club",
  "electro club",
  "latin club",
  "techno club",
];

// ----------------------------------
// TEXT SEARCH (New)
// ----------------------------------
async function fetchTextSearchNew(query, lat, lng) {
  const url = "https://places.googleapis.com/v1/places:searchText";

  const body = {
    textQuery: query,
    pageSize: 20,
    locationBias: {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: 10000,
      },
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": API_KEY,
      "X-Goog-FieldMask": "*",
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (data.error) {
    console.log("❌ TEXTSEARCH ERROR:", data.error.message);
    return [];
  }
  return data.places || [];
}

// ----------------------------------
// NEARBY SEARCH (New) — Version corrigée
// ----------------------------------
async function fetchNearbyNew(lat, lng) {
  const url = "https://places.googleapis.com/v1/places:searchNearby";

  const body = {
    includedTypes: ["night_club", "bar"],
    maxResultCount: 20,
    rankPreference: "DISTANCE",
    locationRestriction: {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: 6000.0,
      },
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": API_KEY,
      "X-Goog-FieldMask": "*",
    },
    body: JSON.stringify(body),
  });

  const data = await res.json();
  if (data.error) {
    console.log("❌ NEARBY ERROR:", data.error.message);
    return [];
  }

  return data.places || [];
}

// ----------------------------------
function generateScanPoints(lat, lng) {
  const d = 0.03;
  return [
    [lat, lng],
    [lat + d, lng],
    [lat - d, lng],
    [lat, lng + d],
    [lat, lng - d],
    [lat + d, lng + d],
    [lat - d, lng - d],
  ];
}

// ----------------------------------
async function processCity(cityFile) {
  const jsonPath = path.join("data", "clubs", cityFile);
  const raw = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));

  const cityName = cityFile.replace(".json", "").toLowerCase();

  console.log(`\n=========== SCANNING ${cityName.toUpperCase()} ===========`);

  let lat, lng;

  // garder TOUTES les villes existantes EXACTEMENT comme elles sont
  if (raw.clubs?.length > 0 && raw.clubs[0].lat && raw.clubs[0].lng) {
    lat = raw.clubs[0].lat;
    lng = raw.clubs[0].lng;
  } else if (CITY_COORDS[cityName]) {
    ({ lat, lng } = CITY_COORDS[cityName]);
  } else {
    console.log(`❌ Pas de coordonnées → skip`);
    return;
  }

  let results = [];

  // 1 — TEXT SEARCH
  for (const kw of KEYWORDS) {
    const query = `${kw} ${cityName}`;
    const r = await fetchTextSearchNew(query, lat, lng);
    results.push(...r);
  }

  // 2 — NEARBY
  for (const [pLat, pLng] of generateScanPoints(lat, lng)) {
    const r = await fetchNearbyNew(pLat, pLng);
    results.push(...r);
  }

  // Dédoublonnage
  const unique = Object.values(
    results.reduce((acc, p) => {
      if (p.id) acc[p.id] = p;
      return acc;
    }, {})
  );

  console.log(`🎉 ${unique.length} CLUBS UNIQUES`);

  if (unique.length === 0) {
    console.log("⚠️ Aucun résultat → fichier inchangé");
    return;
  }

  const finalData = {
    clubs: unique.map((p) => ({
      id: p.id,
      name: p.displayName?.text || null,
      address: p.formattedAddress || null,
      lat: p.location?.latitude || null,
      lng: p.location?.longitude || null,
      rating: p.rating || null,
      user_ratings_total: p.userRatingCount || 0,
      google_place_id: p.id,
      city: cityName,
    })),
  };

  fs.writeFileSync(jsonPath, JSON.stringify(finalData, null, 2), "utf-8");
  console.log(`💾 Saved → ${jsonPath}`);
}

// ----------------------------------
async function main() {
  const folder = path.join("data", "clubs");
  const files = fs.readdirSync(folder);

  const cityFiles = files.filter(
    (f) => f.endsWith(".json") && !f.includes("-google")
  );

  for (const f of cityFiles) {
    await processCity(f);
  }

  console.log("\n✅ SCAN TERMINÉ POUR TOUTES LES VILLES");
}

main();
