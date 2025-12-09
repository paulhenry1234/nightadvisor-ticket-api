// firebase/savedPosts.ts
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "./firebaseConfig";

/**
 * Toggle save/unsave a post for a user.
 * Structure utilisée :
 * users/{uid}.savedPosts = [postId1, postId2, ...]
 *
 * - Si le post est déjà enregistré → il est supprimé
 * - Sinon → il est ajouté
 *
 * Retourne : le tableau COMPLET mis à jour
 */
export async function toggleSavePost(uid: string, postId: string) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  let arr: string[] = [];

  if (snap.exists()) {
    const data = snap.data() as any;
    if (Array.isArray(data.savedPosts)) {
      arr = data.savedPosts;
    }
  }

  // Toggle logique
  if (arr.includes(postId)) {
    arr = arr.filter((id) => id !== postId);
  } else {
    arr.push(postId);
  }

  // Mise à jour Firestore avec merge
  await setDoc(ref, { savedPosts: arr }, { merge: true });

  return arr;
}

/**
 * Récupération des posts sauvegardés
 * (Optionnel si tu veux les charger dans le profil)
 *
 * Retourne : string[] → liste des postId sauvegardés
 */
export async function getSavedPosts(uid: string): Promise<string[]> {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) return [];

  const arr = snap.data().savedPosts;
  return Array.isArray(arr) ? arr : [];
}
