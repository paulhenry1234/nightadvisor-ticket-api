// scripts/cleanLocalClubs.mjs
// Nettoie tous les data/clubs/*.json pour enlever bars/restaurants

import fs from "fs";
import path from "path";

const CLUBS_DIR = path.join("data", "clubs");
const ALL_PATH = path.join(CLUBS_DIR, "all.json");

if (!fs.existsSync(ALL_PATH)) {
  console.error("❌ data/clubs/all.json introuvable. Lance fetchWorldClubs d'abord.");
  process.exit(1);
}

const allPlaces = JSON.parse(fs.readFileSync(ALL_PATH, "utf-8"));

const placeIndex = new Map();
for (const place of allPlaces) {
  const ids = new Set([
    place.id,
    place.placeId,
    place.place_id,
    place.google_place_id,
  ].filter(Boolean));

  for (const id of ids) {
    placeIndex.set(id, place);
  }
}

const BAD_NAME_KEYWORDS = [
  "restaurant",
  "ristorante",
  "trattoria",
  "cafe",
  "caf\u00e9",
  "coffee",
  "kitchen",
  "bistro",
  "grill",
  "steak",
  "tapas",
  "diner",
  "eatery",
  "brunch",
];

const OK_NAME_KEYWORDS = ["club", "night", "discothe", "disco", "lounge"];

function shouldKeepClub(club) {
  const place =
    placeIndex.get(club.google_place_id) ||
    placeIndex.get(club.googlePlaceId) ||
    placeIndex.get(club.id);

  if (place) {
    const types = Array.isArray(place.types) ? place.types : [];
    const primary = place.primaryType;
    const hasNightClub =
      primary === "night_club" || types.includes("night_club");
    if (hasNightClub) return true;

    const bannedTypes = ["restaurant", "meal_takeaway", "meal_delivery"];
    if (types.some((t) => bannedTypes.includes(t))) return false;
    if (types.includes("bar") && !hasNightClub) return false;

    // fallback: keep if Google dit "bar" mais nom contient club
    const name = (club.name || "").toLowerCase();
    return OK_NAME_KEYWORDS.some((kw) => name.includes(kw));
  }

  const name = (club.name || "").toLowerCase();

  const hasNightKeyword = OK_NAME_KEYWORDS.some((kw) =>
    name.includes(kw)
  );

  const hasBannedKeyword = BAD_NAME_KEYWORDS.some((kw) =>
    name.includes(kw)
  );

  if (hasBannedKeyword && !hasNightKeyword) {
    return false;
  }

  return true;
}

function cleanFile(file) {
  const fullPath = path.join(CLUBS_DIR, file);
  const json = JSON.parse(fs.readFileSync(fullPath, "utf-8"));
  const clubs = Array.isArray(json.clubs) ? json.clubs : [];

  const before = clubs.length;
  const cleaned = clubs.filter(shouldKeepClub);
  const removed = before - cleaned.length;

  if (removed > 0) {
    console.log(`⚠️  ${file}: removed ${removed}/${before}`);
  } else {
    console.log(`✅ ${file}: no change (${before})`);
  }

  const next = { ...json, clubs: cleaned };
  fs.writeFileSync(fullPath, JSON.stringify(next, null, 2), "utf-8");
}

const files = fs
  .readdirSync(CLUBS_DIR)
  .filter((file) => file.endsWith(".json") && file !== "all.json");

for (const file of files) {
  cleanFile(file);
}

console.log("✨ Nettoyage terminé");
