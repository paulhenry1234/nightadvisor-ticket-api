import fs from "fs";
import path from "path";

const DIR = path.join(process.cwd(), "data", "clubs");

function loadJSON(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function similar(a, b) {
  a = a.toLowerCase();
  b = b.toLowerCase();
  return a === b || a.includes(b) || b.includes(a);
}

function mergeCity(slug) {
  const mainPath = path.join(DIR, `${slug}.json`);
  const googlePath = path.join(DIR, `${slug}-google.json`);

  if (!fs.existsSync(mainPath) || !fs.existsSync(googlePath)) return;

  const main = loadJSON(mainPath);
  const google = loadJSON(googlePath);

  const existing = new Map();
  main.clubs.forEach(c => existing.set(c.id ?? c.name, c));

  for (const g of google.clubs) {
    const dup = [...existing.values()].find(c =>
      similar(c.name, g.name) ||
      c.address === g.address
    );

    if (!dup) {
      main.clubs.push(g);
      existing.set(g.id, g);
    }
  }

  fs.writeFileSync(mainPath, JSON.stringify(main, null, 2));
  console.log(`✔️ Merged → ${slug}.json`);
}

function main() {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith("-google.json"));
  const slugs = files.map(f => f.replace("-google.json", ""));

  for (const slug of slugs) mergeCity(slug);

  console.log("\n🎉 DONE merging.");
}

main();
