// firebase/favorites.ts
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

/* ============================================================================
   LOAD FAVORITES SAFELY
============================================================================ */
export async function loadFavorites(uid: string): Promise<string[]> {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) return [];

  const data = snap.data() || {};
  const favs = Array.isArray(data.favorites) ? data.favorites : [];

  return favs;
}

/* ============================================================================
   TOGGLE FAVORITE
   - Adds or removes a club from favorites
   - Always returns the updated array
   - Never crashes on invalid Firestore data
============================================================================ */
export async function toggleFavorite(
  uid: string,
  placeId: string
): Promise<string[]> {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  let favs: string[] = [];

  if (snap.exists()) {
    const data = snap.data() || {};
    favs = Array.isArray(data.favorites) ? data.favorites : [];
  }

  // REMOVE
  if (favs.includes(placeId)) {
    favs = favs.filter((x) => x !== placeId);
  }

  // ADD
  else {
    if (favs.length >= 3) {
      favs = [...favs.slice(1), placeId];
    } else {
      favs = [...favs, placeId];
    }
  }

  // SAVE
  await setDoc(ref, { favorites: favs }, { merge: true });

  return favs;
}
