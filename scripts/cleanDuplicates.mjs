import fs from "fs";
import path from "path";

const DIR = path.join(process.cwd(), "data", "clubs");

function load(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function main() {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith(".json") && !f.includes("-google"));

  for (const f of files) {
    const p = path.join(DIR, f);
    const data = load(p);

    const seen = new Map();

    const clean = [];
    for (const c of data.clubs) {
      const key = `${c.name.toLowerCase()}-${c.address}`;
      if (!seen.has(key)) {
        seen.set(key, true);
        clean.push(c);
      }
    }

    data.clubs = clean;
    fs.writeFileSync(p, JSON.stringify(data, null, 2));
    console.log(`✔️ Cleaned → ${f}`);
  }

  console.log("\n🎉 DONE cleaning.");
}

main();
