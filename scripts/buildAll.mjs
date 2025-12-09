// scripts/buildAll.mjs
import fs from "fs";
import path from "path";

async function main() {
  const clubsFolder = path.join("data", "clubs");
  const files = fs.readdirSync(clubsFolder);

  const cityFiles = files.filter(
    (f) =>
      f.endsWith(".json") &&
      f !== "all.json" && // au cas où
      !f.startsWith(".")
  );

  let allClubs = [];

  console.log(`\n📂 Fusion de ${cityFiles.length} fichiers ville...`);

  for (const file of cityFiles) {
    const filePath = path.join(clubsFolder, file);
    const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));

    if (Array.isArray(raw.clubs)) {
      allClubs.push(...raw.clubs);
      console.log(` + ${raw.clubs.length} clubs depuis ${file}`);
    } else {
      console.log(` ⚠️ Pas de "clubs" array dans ${file}, skip.`);
    }
  }

  // Dédoublonnage par google_place_id ou id
  const unique = Object.values(
    allClubs.reduce((acc, club) => {
      const key = club.google_place_id || club.id;
      if (!key) return acc;
      acc[key] = club;
      return acc;
    }, {})
  );

  console.log(`\n🎉 TOTAL : ${unique.length} CLUBS UNIQUES APRÈS DÉDOUBLONNAGE`);

  const savePath = path.join("data", "clubs", "all.json");
  const finalData = { clubs: unique };

  fs.writeFileSync(savePath, JSON.stringify(finalData, null, 2), "utf-8");

  console.log(`💾 Saved → ${savePath}`);
  console.log("\n✅ BUILD ALL TERMINÉ");
}

main();
