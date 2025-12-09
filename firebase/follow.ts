// app/firebase/follows.ts
import {
    collection,
    deleteDoc,
    doc,
    getDocs,
    serverTimestamp,
    setDoc,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

/**
 * Sous-collection "following" d'un user
 * Path : follows/{uid}/following/{otherUid}
 */
function followingCol(uid: string) {
  return collection(db, "follows", uid, "following");
}

/**
 * Suivre un utilisateur
 */
export async function followUser(currentUid: string, targetUid: string) {
  if (!currentUid || !targetUid || currentUid === targetUid) return;

  const ref = doc(db, "follows", currentUid, "following", targetUid);
  await setDoc(ref, {
    createdAt: serverTimestamp(),
  });
}

/**
 * Se désabonner
 */
export async function unfollowUser(currentUid: string, targetUid: string) {
  if (!currentUid || !targetUid || currentUid === targetUid) return;

  const ref = doc(db, "follows", currentUid, "following", targetUid);
  await deleteDoc(ref);
}

/**
 * Récupérer tous les UID que "uid" suit
 */
export async function getFollowingIds(uid: string): Promise<string[]> {
  if (!uid) return [];

  const snap = await getDocs(followingCol(uid));
  return snap.docs.map((d) => d.id); // l'id du doc = uid suivi
}
