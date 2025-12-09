// app/data/forYouPreferences.ts
// Central utilities to persist and merge taste/profile signals for For You.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../../firebase/firebaseConfig";

export type ForYouPrefs = {
  music: Record<string, number>;
  clientele: Record<string, number>;
  vibe: Record<string, number>;
  cities: Record<string, number>;
  visitedClubIds: string[];
  lastVisited?: {
    clubId?: string;
    cityKey?: string;
    cityName?: string;
  } | null;
};

export type QuestionnaireAnswers = {
  clubStyles?: string[];
  crowdVibes?: string[];
  nightGoals?: string[];
};

const STORAGE_KEY = "na_for_you_prefs";

const emptyBuckets = () => ({});

export const createEmptyForYouPrefs = (): ForYouPrefs => ({
  music: emptyBuckets(),
  clientele: emptyBuckets(),
  vibe: emptyBuckets(),
  cities: emptyBuckets(),
  visitedClubIds: [],
  lastVisited: null,
});

const normalizeNumber = (value: unknown) => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeBucket = (raw: any): Record<string, number> => {
  if (!raw || typeof raw !== "object") return {};
  return Object.entries(raw).reduce<Record<string, number>>((acc, [key, value]) => {
    const parsed = normalizeNumber(value);
    if (parsed === 0) return acc;
    acc[key.toLowerCase()] = parsed;
    return acc;
  }, {});
};

export const normalizeForYouPrefs = (
  raw?: Partial<ForYouPrefs> | null
): ForYouPrefs => {
  if (!raw) return createEmptyForYouPrefs();
  return {
    music: normalizeBucket(raw.music),
    clientele: normalizeBucket(raw.clientele),
    vibe: normalizeBucket(raw.vibe),
    cities: normalizeBucket(raw.cities),
    visitedClubIds: Array.isArray(raw.visitedClubIds)
      ? Array.from(new Set(raw.visitedClubIds.filter(Boolean)))
      : [],
    lastVisited:
      raw.lastVisited && typeof raw.lastVisited === "object"
        ? raw.lastVisited
        : null,
  };
};

const mergeBuckets = (
  target: Record<string, number>,
  source: Record<string, number>
) => {
  Object.entries(source).forEach(([key, value]) => {
    target[key] = (target[key] || 0) + normalizeNumber(value);
  });
};

export const combineForYouPrefs = (
  ...entries: (Partial<ForYouPrefs> | null | undefined)[]
): ForYouPrefs => {
  return entries.reduce<ForYouPrefs>((acc, entry) => {
    if (!entry) return acc;
    const normalized = normalizeForYouPrefs(entry);
    mergeBuckets(acc.music, normalized.music);
    mergeBuckets(acc.clientele, normalized.clientele);
    mergeBuckets(acc.vibe, normalized.vibe);
    mergeBuckets(acc.cities, normalized.cities);
    if (normalized.visitedClubIds.length) {
      acc.visitedClubIds = Array.from(
        new Set([...acc.visitedClubIds, ...normalized.visitedClubIds])
      );
    }
    if (normalized.lastVisited) {
      acc.lastVisited = normalized.lastVisited;
    }
    return acc;
  }, createEmptyForYouPrefs());
};

export const readLocalForYouPrefs = async (): Promise<ForYouPrefs> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyForYouPrefs();
    const parsed = JSON.parse(raw);
    return combineForYouPrefs(parsed);
  } catch (err) {
    console.log("readLocalForYouPrefs error", err);
    return createEmptyForYouPrefs();
  }
};

export const writeLocalForYouPrefs = async (prefs: ForYouPrefs) => {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch (err) {
    console.log("writeLocalForYouPrefs error", err);
  }
};

export const fetchRemoteForYouPrefs = async (
  uid: string
): Promise<ForYouPrefs | null> => {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (!snap.exists()) return null;
    const data = snap.data() as any;
    return combineForYouPrefs(data?.forYouProfile);
  } catch (err) {
    console.log("fetchRemoteForYouPrefs error", err);
    return null;
  }
};

export const writeRemoteForYouPrefs = async (uid: string, prefs: ForYouPrefs) => {
  try {
    await setDoc(
      doc(db, "users", uid),
      { forYouProfile: prefs },
      { merge: true }
    );
  } catch (err) {
    console.log("writeRemoteForYouPrefs error", err);
  }
};

export const persistForYouPrefs = async (
  prefs: ForYouPrefs,
  userId?: string | null
) => {
  await writeLocalForYouPrefs(prefs);
  if (userId) {
    await writeRemoteForYouPrefs(userId, prefs);
  }
};

const normalizeLabel = (value: string) => value.trim().toLowerCase();

const addSelections = (
  bucket: Record<string, number>,
  selections: string[] | undefined,
  weight: number
) => {
  if (!Array.isArray(selections)) return;
  selections.forEach((entry) => {
    const key = normalizeLabel(entry);
    if (!key) return;
    bucket[key] = (bucket[key] || 0) + weight;
  });
};

export const questionnaireToPrefs = (
  answers?: QuestionnaireAnswers | null
): ForYouPrefs => {
  if (!answers) return createEmptyForYouPrefs();
  const next = createEmptyForYouPrefs();
  addSelections(next.music, answers.clubStyles, 4);
  addSelections(next.clientele, answers.crowdVibes, 3);
  addSelections(next.vibe, answers.nightGoals, 2.5);
  return next;
};
