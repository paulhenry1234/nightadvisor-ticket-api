#!/usr/bin/env node
import fetch from "node-fetch";
import fs from "node:fs";
import path from "node:path";

// ----------------------------------
// 🔑 GOOGLE PLACES API (NEW)
// ----------------------------------
const API_KEY = "MA_CLE"; // ← Mets ta clé ici

const CLUBS_PATH = path.join(process.cwd(), "data", "clubs", "paris.json");
const GOOGLE_API_BASE = "https://places.googleapis.com/v1/places";
const REQUEST_DELAY_MS = 280;
const FIELD_MASK = [
  "openingHours",
  "priceLevel",
  "reviews",
  "types",
  "userRatingCount",
].join(",");

const DAY_LABELS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const formatTime = (value) =>
  typeof value === "string" && value.length === 4
    ? `${value.slice(0, 2)}h${value.slice(2)}`
    : value;

const formatOpeningHours = (openingHours) => {
  if (!openingHours) return undefined;
  if (Array.isArray(openingHours.weekday_text) && openingHours.weekday_text.length) {
    return openingHours.weekday_text
      .map((line) => line.replace(/\s+–\s+/, " - "))
      .join(" · ");
  }
  return undefined;
};

const PRICE_LEVELS = {
  0: "€",
  1: "€",
  2: "€€",
  3: "€€€",
  4: "€€€€",
};

const formatPriceLevel = (level) => {
  if (typeof level !== "number") return undefined;
  return PRICE_LEVELS[level] ?? "€€";
};

const formatHighlightReview = (review) => {
  if (!review?.text) return undefined;
  const text = review.text.trim().replace(/\s+/g, " ");
  return text.length > 280 ? `${text.slice(0, 280).trim()}…` : text;
};

const formatAmbiance = (tags) => {
  if (!tags?.length) return undefined;
  return `Vibes ${tags.slice(0, 3).join(" · ")}`;
};

const estimateAttendance = (count) => {
  if (typeof count !== "number") return undefined;
  if (count >= 2500) return "Affluence très élevée";
  if (count >= 1200) return "Affluence élevée";
  if (count >= 600) return "Affluence régulière";
  return "Affluence intimiste";
};

const TYPE_BLACKLIST = new Set([
  "establishment",
  "point_of_interest",
  "place_of_worship",
  "premise",
]);

const humanizeType = (type) => {
  const overrides = {
    night_club: "Nightclub",
    dance_club: "Club de danse",
    bar: "Bar",
    restaurant: "Restaurant",
  };
  return (
    overrides[type] ??
    type
      .split("_")
      .map((token) => token.charAt(0).toUpperCase() + token.slice(1))
      .join(" ")
  );
};

const deriveTags = (types) => {
  if (!Array.isArray(types)) return [];
  const seen = new Set();
  return types
    .filter((type) => type && !TYPE_BLACKLIST.has(type))
    .map((type) => humanizeType(type))
    .filter((label) => {
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    })
    .slice(0, 4);
};

const fetchPlaceDetails = async (placeId) => {
  const url = new URL(`${GOOGLE_API_BASE}/${placeId}:getDetails`);
  url.searchParams.set("key", API_KEY);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fieldMask: {
          paths: FIELD_MASK.split(",").map((part) => part.trim()),
        },
        languageCode: "fr",
      }),
    });

    const payloadText = await response.text();
    const payload = payloadText.trim() ? JSON.parse(payloadText) : {};

    if (!response.ok) {
      console.error(
        `⚠️ ${placeId} → ${response.status} ${
          payload.error?.message || ""
        }`.trim()
      );
      return null;
    }

    if (!payload.result) {
      console.error(`⚠️ ${placeId} → pas de résultat`, payload);
      return null;
    }

    return payload.result;
  } catch (err) {
    console.error(`💥 ${placeId} → ${err.message}`);
    return null;
  }
};

const run = async () => {
  if (!fs.existsSync(CLUBS_PATH)) {
    console.error("❌ Fichier paris.json introuvable :", CLUBS_PATH);
    process.exit(1);
  }

  const content = JSON.parse(fs.readFileSync(CLUBS_PATH, "utf-8"));
  const clubs = Array.isArray(content?.clubs) ? content.clubs : [];

  let updated = 0;

  for (const club of clubs) {
    if (!club.google_place_id) continue;

    const details = await fetchPlaceDetails(club.google_place_id);
    if (!details) {
      await sleep(REQUEST_DELAY_MS);
      continue;
    }

    const deduced = {};
    const tags = deriveTags(details.types);
    if (tags.length) deduced.tags = tags;

    const hours = formatOpeningHours(details.openingHours);
    if (hours) deduced.hours = hours;

    const price = formatPriceLevel(details.priceLevel);
    if (price) deduced.estimatedPrice = price;

    const ambiance = formatAmbiance(tags);
    if (ambiance) deduced.ambiance = ambiance;

    const highlight = formatHighlightReview(details.reviews?.[0]);
    if (highlight) deduced.highlightReview = highlight;

    const attendance = estimateAttendance(details.userRatingCount);
    if (attendance) deduced.averageAttendance = attendance;

    if (!Object.keys(deduced).length) {
      await sleep(REQUEST_DELAY_MS);
      continue;
    }

    const nextDetails = { ...(club.details || {}) };
    let mutated = false;

    for (const [key, value] of Object.entries(deduced)) {
      if (nextDetails[key] !== value) {
        nextDetails[key] = value;
        mutated = true;
      }
    }

    if (mutated) {
      club.details = nextDetails;
      updated += 1;
      console.log(
        `✅ ${club.name} mis à jour (${Object.keys(deduced).join(", ")})`
      );
    } else {
      console.log(`ℹ️  ${club.name} déjà à jour`);
    }

    await sleep(REQUEST_DELAY_MS);
  }

  if (updated > 0) {
    fs.writeFileSync(CLUBS_PATH, JSON.stringify(content, null, 2), "utf-8");
    console.log(`\n💾 ${updated} club(s) mis à jour dans data/clubs/paris.json`);
  } else {
    console.log("\nℹ️  Aucun changement détecté");
  }
};

run().catch((err) => {
  console.error("Script interrompu :", err);
  process.exit(1);
});
