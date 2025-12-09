// ============================================================================
// NightAdvisor — Merge Local Clubs + Google Clubs (Paris)
// Version FULL AUTO — garde tes données, complète avec Google, corrige doublons
// ============================================================================

import fs from "fs";
import path from "path";

// Entrées
const LOCAL_PATH = path.join("data", "clubs", "paris.json");
const GOOGLE_PATH = path.join("data", "clubs", "paris-google.json");

// Sortie (on remplace paris.json directement)
const OUTPUT_PATH = LOCAL_PATH;


// ============================================================================
// 📌 Helpers
// ============================================================================
function normalizeName(str) {
  return str
    ?.toLowerCase()
    .replace(/[^a-z0-9]+/g, "") // retire espaces, accents, ponctuation
    .trim();
}

function mergeOne(local, google) {
  return {
    id: local.id || google.id,
    name: local.name || google.name,
    address: local.address || google.address,
    lat: local.lat || google.lat,
    lng: local.lng || google.lng,
    rating: local.rating || google.rating,
    user_ratings_total: local.user_ratings_total || google.user_ratings_total,
    imageSource: local.imageSource || null,

    // === TES INFOS PERSONNALISÉES ===
    tags: local.tags || {},

    // S'il y a d'autres champs → on fusionne
    ...local,
  };
}


// ============================================================================
// 📌 MAIN
// ============================================================================
async function main() {
  console.log("🔄 Merging local + Google clubs…");

  const local = JSON.parse(fs.readFileSync(LOCAL_PATH, "utf8")).clubs || [];
  const google = JSON.parse(fs.readFileSync(GOOGLE_PATH, "utf8"));

  // Index Google par nom normalisé
  const googleMap = new Map();
  for (const g of google) {
    googleMap.set(normalizeName(g.name), g);
  }

  const merged = [];

  // --- 1) On fusionne tous les clubs locaux
  for (const c of local) {
    const norm = normalizeName(c.name);
    const g = googleMap.get(norm);
    if (g) googleMap.delete(norm);

    merged.push(mergeOne(c, g || {}));
  }

  // --- 2) On ajoute les clubs Google manquants
  for (const g of googleMap.values()) {
    merged.push(mergeOne({}, g));
  }

  console.log(`\n📌 Clubs initiaux: ${local.length}`);
  console.log(`📌 Clubs Google trouvés: ${google.length}`);
  console.log(`📌 Clubs finaux fusionnés: ${merged.length}`);

  // Écriture finale
  fs.writeFileSync(
    OUTPUT_PATH,
    JSON.stringify({ clubs: merged }, null, 2)
  );

  console.log(`\n💾 Écriture OK → ${OUTPUT_PATH}`);
}

main().catch(console.error);
