// firebase/users.ts
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebase/firebaseConfig";

/* ============================================================================
   TYPES
============================================================================ */

export type UserProfile = {
  username: string;
  display: string;
  firstName: string;
  lastName: string;
  birthDate: string;
  avatar: string;
  location: string;
  pronouns: string;
  bio: string;
  stats: { followers: number; following: number };
  links: { id: string; label: string; url: string }[];
};

export type UserDocument = UserProfile & {
  createdAt: number;
  updatedAt: number;
};

/* ============================================================================
   DEFAULT EMPTY PROFILE
============================================================================ */

export function defaultUserProfile(): UserProfile {
  return {
    username: "",
    display: "",
    firstName: "",
    lastName: "",
    birthDate: "",
    avatar: "",
    location: "",
    pronouns: "",
    bio: "",
    stats: { followers: 0, following: 0 },
    links: [],
  };
}

function userRef(uid: string) {
  return doc(db, "users", uid);
}

/* ============================================================================
   ENSURE USER DOCUMENT (called after login/signup)
============================================================================ */

export async function ensureUserDocument(
  uid: string,
  initial?: Partial<UserProfile>
) {
  const ref = userRef(uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    const now = Date.now();
    const profile = {
      ...defaultUserProfile(),
      ...initial,
    };

    await setDoc(ref, {
      ...profile,
      createdAt: now,
      updatedAt: now,
    });

    return;
  }

  // Merge propre
  const data = snap.data() as any;
  const now = Date.now();

  const merged: UserDocument = {
    username: data.username ?? "",
    display: data.display ?? "",
    firstName: data.firstName ?? "",
    lastName: data.lastName ?? "",
    birthDate: data.birthDate ?? "",
    avatar: data.avatar ?? "",
    location: data.location ?? "",
    pronouns: data.pronouns ?? "",
    bio: data.bio ?? "",
    stats: data.stats ?? { followers: 0, following: 0 },
    links: Array.isArray(data.links) ? data.links : [],

    createdAt: data.createdAt ?? now,
    updatedAt: now,
  };

  await setDoc(ref, merged, { merge: true });
}

/* ============================================================================
   READ PROFILE
============================================================================ */

export async function getUserProfile(uid: string): Promise<UserProfile> {
  const ref = userRef(uid);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    await ensureUserDocument(uid);
    return defaultUserProfile();
  }

  const data = snap.data() as any;

  return {
    username: data.username ?? "",
    display: data.display ?? "",
    firstName: data.firstName ?? "",
    lastName: data.lastName ?? "",
    birthDate: data.birthDate ?? "",
    avatar: data.avatar ?? "",
    location: data.location ?? "",
    pronouns: data.pronouns ?? "",
    bio: data.bio ?? "",
    stats: data.stats ?? { followers: 0, following: 0 },
    links: Array.isArray(data.links) ? data.links : [],
  };
}

/* ============================================================================
   UPDATE PROFILE
============================================================================ */

export type UserProfileUpdate = Partial<UserProfile>;

export async function updateUserProfile(uid: string, updates: UserProfileUpdate) {
  const ref = userRef(uid);
  const snap = await getDoc(ref);

  const current = snap.exists()
    ? (snap.data() as any)
    : defaultUserProfile();

  const next: UserProfile = {
    username: updates.username ?? current.username ?? "",
    display: updates.display ?? current.display ?? "",
    firstName: updates.firstName ?? current.firstName ?? "",
    lastName: updates.lastName ?? current.lastName ?? "",
    birthDate: updates.birthDate ?? current.birthDate ?? "",
    avatar: updates.avatar ?? current.avatar ?? "",
    location: updates.location ?? current.location ?? "",
    pronouns: updates.pronouns ?? current.pronouns ?? "",
    bio: updates.bio ?? current.bio ?? "",
    stats: current.stats ?? { followers: 0, following: 0 },
    links: updates.links ?? current.links ?? [],
  };

  await setDoc(
    ref,
    {
      ...next,
      updatedAt: Date.now(),
    },
    { merge: true }
  );

  return next;
}

/* ============================================================================
   USERNAME HELPERS
============================================================================ */

const USERNAME_ALLOWED = /[^a-z0-9_]/g;

export function normalizeUsername(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(USERNAME_ALLOWED, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const clean = normalizeUsername(username);
  if (!clean) return false;
  const q = query(
    collection(db, "users"),
    where("username", "==", clean),
    limit(1)
  );
  const snap = await getDocs(q);
  return snap.empty;
}

export async function generateUsernameSuggestions(
  base: string,
  count = 3
): Promise<string[]> {
  const cleanBase = normalizeUsername(base) || "nightuser";
  const suggestions: string[] = [];
  let attempt = 0;
  while (suggestions.length < count && attempt < count * 5) {
    const suffix = Math.floor(100 + Math.random() * 900);
    const candidate = normalizeUsername(`${cleanBase}${suffix}`);
    if (!candidate) {
      attempt += 1;
      continue;
    }
    // eslint-disable-next-line no-await-in-loop
    const available = await isUsernameAvailable(candidate);
    if (available) suggestions.push(candidate);
    attempt += 1;
  }
  while (suggestions.length < count) {
    suggestions.push(`${cleanBase}${Math.floor(Math.random() * 9999)}`);
  }
  return suggestions;
}
