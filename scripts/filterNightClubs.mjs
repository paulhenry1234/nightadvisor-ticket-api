import fs from 'fs/promises';
import path from 'path';

const clubsDir = path.join(process.cwd(), 'data', 'clubs');
const allClubsPath = path.join(clubsDir, 'all.json');

/**
 * Load the master clubs list so we can look up the place types that come
 * from the Google Places metadata.
 */
const allClubsRaw = await fs.readFile(allClubsPath, 'utf8');
const allClubs = JSON.parse(allClubsRaw);
const typesById = new Map(allClubs.map((club) => [club.id, new Set(club.types ?? [])]));

const files = await fs.readdir(clubsDir);
const cityFiles = files.filter((name) => name.endsWith('.json') && name !== 'all.json');

let totalRemoved = 0;
let filesTouched = 0;

for (const filename of cityFiles) {
  const filePath = path.join(clubsDir, filename);
  const raw = await fs.readFile(filePath, 'utf8');
  const content = JSON.parse(raw);
  if (!Array.isArray(content.clubs)) continue;

  const originalCount = content.clubs.length;
  const filteredClubs = [];
  let removed = 0;

  for (const club of content.clubs) {
    const types = typesById.get(club.id);
    if (types === undefined) {
      filteredClubs.push(club); // fallback if we lack metadata
      continue;
    }

    if (types.has('night_club')) {
      filteredClubs.push(club);
    } else {
      removed += 1;
    }
  }

  if (removed === 0) continue;

  content.clubs = filteredClubs;
  await fs.writeFile(filePath, JSON.stringify(content, null, 2) + '\n', 'utf8');
  filesTouched += 1;
  totalRemoved += removed;
  console.log(`${filename}: removed ${removed} entries (left ${filteredClubs.length})`);
}

console.log(`Done filtering (${filesTouched} files changed, ${totalRemoved} entries removed).`);
