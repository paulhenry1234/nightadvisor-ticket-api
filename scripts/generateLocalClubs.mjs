// scripts/generateLocalClubs.mjs
import fs from "fs";
import path from "path";

// === Chemins CORRIGÉS ===
const BASE_DIR = path.join(process.cwd(), "data", "clubs");
const PARIS_FINAL_PATH = path.join(BASE_DIR, "paris-final.json");
const OUTPUT_TS_PATH = path.join(BASE_DIR, "localClubs.ts");

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

function escapeString(str = "") {
  return str.replace(/\\/g, "\\\\").replace(/`/g, "\\`");
}

function main() {
  if (!fs.existsSync(PARIS_FINAL_PATH)) {
    console.error("❌ paris-final.json introuvable:", PARIS_FINAL_PATH);
    process.exit(1);
  }

  const paris = readJson(PARIS_FINAL_PATH).clubs || [];

  const lines = [];

  lines.push(`// AUTO-GENERATED — ne pas éditer à la main`);
  lines.push(`export type LocalClub = {`);
  lines.push(`  id: string;`);
  lines.push(`  name: string;`);
  lines.push(`  address: string;`);
  lines.push(`  city: string;`);
  lines.push(`  lat: number | null;`);
  lines.push(`  lng: number | null;`);
  lines.push(`  rating: number | null;`);
  lines.push(`  user_ratings_total: number;`);
  lines.push(`  google_place_id?: string | null;`);
  lines.push(`  photo_reference?: string | null;`);
  lines.push(`};`);
  lines.push("");
  lines.push(`export const localClubs: LocalClub[] = [`);

  for (const c of paris) {
    lines.push("  {");
    lines.push(`    id: \`${escapeString(c.id)}\`,`);
    lines.push(`    name: \`${escapeString(c.name)}\`,`);
    lines.push(`    address: \`${escapeString(c.address)}\`,`);
    lines.push(`    city: \`Paris\`,`);
    lines.push(`    lat: ${c.lat ?? "null"},`);
    lines.push(`    lng: ${c.lng ?? "null"},`);
    lines.push(`    rating: ${c.rating ?? "null"},`);
    lines.push(`    user_ratings_total: ${c.user_ratings_total ?? 0},`);
    lines.push(`    google_place_id: ${c.google_place_id ? "`" + escapeString(c.google_place_id) + "`" : "null"},`);
    lines.push(`    photo_reference: ${c.photo_reference ? "`" + escapeString(c.photo_reference) + "`" : "null"},`);
    lines.push("  },");
  }

  lines.push("];");
  lines.push("");
  lines.push("export default localClubs;");

  fs.writeFileSync(OUTPUT_TS_PATH, lines.join("\n"), "utf8");
  console.log(`💾 Generated ${OUTPUT_TS_PATH}`);
}

main();
