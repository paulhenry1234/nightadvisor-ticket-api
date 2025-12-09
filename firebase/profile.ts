// firebase/profile.ts
import {
    doc,
    getDoc,
    setDoc,
    updateDoc,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

/* ============================================================================
   TYPES
============================================================================ */
export type ProfileLink = {
  id: string;
  label: string;
  url: string;
};

export type UserProfilePayload = {
  displayName?: string;
  avatarUrl?: string;
  pronouns?: string;
  bio?: string;
  location?: string;
  links?: ProfileLink[];
};

/* ============================================================================
   ENSURE USER DOCUMENT EXISTS
============================================================================ */
export async function ensureUserProfile(uid: string) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    await setDoc(ref, {
      username: "", // (sera rempli plus tard si tu veux)
      displayName: "",
      avatarUrl: "",
      pronouns: "",
      bio: "",
      location: "",
      favorites: [],
      stats: { followers: 0, following: 0 },
      links: [],

      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }
}

/* ============================================================================
   GET USER PROFILE (SCALABLE + CLEAN)
============================================================================ */
export async function getUserProfile(uid: string) {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) return null;

  const d = snap.data();

  return {
    username: d.username ?? "",
    displayName: d.displayName ?? "",
    avatarUrl: d.avatarUrl ?? "",
    pronouns: d.pronouns ?? "",
    bio: d.bio ?? "",
    location: d.location ?? "",
    favorites: Array.isArray(d.favorites) ? d.favorites : [],
    stats: d.stats ?? { followers: 0, following: 0 },

    links: Array.isArray(d.links)
      ? d.links.map((l: any, i: number) => ({
          id: String(l.id ?? `link_${i}`),
          label: String(l.label ?? ""),
          url: String(l.url ?? ""),
        }))
      : [],

    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
  };
}

/* ============================================================================
   UPDATE USER PROFILE (UTILISÉ PAR EDIT PROFILE)
============================================================================ */
export async function updateUserProfile(
  uid: string,
  data: UserProfilePayload
) {
  const ref = doc(db, "users", uid);

  // On rajoute updatedAt pour garder une timeline propre
  const payload: UserProfilePayload & { updatedAt: number } = {
    ...data,
    updatedAt: Date.now(),
  };

  await updateDoc(ref, payload);
}
