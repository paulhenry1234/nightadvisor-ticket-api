// firebase/lists.ts
// ————————————————————————————————
// NIGHTADVISOR — LISTS SYSTEM (FIX 2025)
// ————————————————————————————————

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  setDoc
} from "firebase/firestore";

import { db } from "../firebase/firebaseConfig";

/* ============================================================================
   TYPES
============================================================================ */

export type ClubPayload = {
  id: string;
  placeId: string;
  name: string;
  city: string;
  image: string | null;
  myRating: number;
  globalRating: number;
};

export type ListPayload = {
  id: string;
  ownerId?: string;
  title: string;
  description: string;
  collaborative: boolean;
  private: boolean;
  kind?: "visited" | "todo";
  clubs?: ClubPayload[];
};

/* ============================================================================
   HELPERS
============================================================================ */

function safe<T>(v: T | null | undefined, fallback: T): T {
  return v === undefined || v === null ? fallback : v;
}

function normalizeClub(raw: any): ClubPayload {
  return {
    id: safe(raw.id, "unknown"),
    placeId: safe(raw.placeId, safe(raw.id, "unknown")),
    name: safe(raw.name, "Unknown Club"),
    city: safe(raw.city, ""),
    image: raw.image ?? null,
    myRating: typeof raw.myRating === "number" ? raw.myRating : 0,
    globalRating: typeof raw.globalRating === "number" ? raw.globalRating : 0,
  };
}

function normalizeList(raw: any): ListPayload {
  const base: ListPayload = {
    id: safe(raw.id, `list_${Date.now()}`),
    ownerId: safe(raw.ownerId, ""),
    title: safe(raw.title, ""),
    description: safe(raw.description, ""),
    collaborative: !!raw.collaborative,
    private: !!raw.private,
  };

  if (raw.kind === "visited" || raw.kind === "todo") {
    (base as any).kind = raw.kind;
  }

  if (Array.isArray(raw.clubs)) {
    base.clubs = raw.clubs.map(normalizeClub);
  }
  return base;
}

/* ============================================================================
   COLLECTION REFS
============================================================================ */

function listsCol() {
  return collection(db, "lists");
}

function listDoc(listId: string) {
  return doc(db, "lists", listId);
}

function clubsCol(listId: string) {
  return collection(db, "lists", listId, "clubs");
}

function clubDoc(listId: string, clubId: string) {
  return doc(db, "lists", listId, "clubs", clubId);
}

/* ============================================================================
   DEFAULT LISTS AUTO-CREATED
============================================================================ */

function buildDefaults(ownerId: string): ListPayload[] {
  return [
    {
      id: `visited_${ownerId}`,
      ownerId,
      title: "Already been",
      description: "Clubs you've been to",
      collaborative: false,
      private: false,
      kind: "visited",
    },
    {
      id: `todo_${ownerId}`,
      ownerId,
      title: "To-do list",
      description: "Clubs you want to try",
      collaborative: false,
      private: false,
      kind: "todo",
    },
  ];
}

/* ============================================================================
   GET USER LISTS (AUTO CREATE DEFAULT LISTS)
============================================================================ */

export async function getUserLists(uid: string): Promise<ListPayload[]> {
  const snap = await getDocs(listsCol());

  let lists: ListPayload[] = [];

  snap.forEach((d) => {
    const data = normalizeList(d.data());
    if (data.ownerId === uid)
      lists.push({ ...data, id: d.id });
  });

  // create defaults if missing
  const defaults = buildDefaults(uid);
  const have = new Set(lists.map((l) => l.id));

  const missing = defaults.filter((def) => !have.has(def.id));

  for (const m of missing) {
    await setDoc(listDoc(m.id), m);
    lists.push(m);
  }

  return lists;
}

/* ============================================================================
   CREATE NEW LIST — FIXED EXPORT
============================================================================ */

export async function createList(
  uid: string,
  draft: {
    title: string;
    description: string;
    collaborative: boolean;
    private: boolean;
  }
) {
  const id = `list_${Date.now()}`;

  const payload: ListPayload = {
    id,
    ownerId: uid,
    title: draft.title || "",
    description: draft.description || "",
    collaborative: !!draft.collaborative,
    private: !!draft.private,
  };

  await setDoc(listDoc(id), payload);

  return id;
}

/* ============================================================================
   ADD CLUB TO LIST
============================================================================ */

export async function addClubToList(
  uid: string,
  listId: string,
  club: ClubPayload
) {
  const snap = await getDoc(listDoc(listId));
  if (!snap.exists()) return;

  const list = snap.data() as ListPayload;
  if (list.ownerId !== uid) return;

  const normalized = normalizeClub(club);

  await setDoc(clubDoc(listId, normalized.placeId), normalized, {
    merge: true,
  });
}

/* ============================================================================
   REMOVE CLUB
============================================================================ */

export async function removeClubFromList(
  uid: string,
  listId: string,
  clubId: string
) {
  const snap = await getDoc(listDoc(listId));
  if (!snap.exists()) return;

  const list = snap.data() as ListPayload;
  if (list.ownerId !== uid) return;

  await deleteDoc(clubDoc(listId, clubId));
}

/* ============================================================================
   GET CLUBS FROM LIST
============================================================================ */

export async function getClubsFromList(listId: string): Promise<ClubPayload[]> {
  const snap = await getDocs(clubsCol(listId));

  const arr: ClubPayload[] = [];
  snap.forEach((d) => arr.push(normalizeClub(d.data())));

  return arr;
}

/* ============================================================================
   MASS SAVE LISTS
============================================================================ */

export async function saveFullLists(
  uid: string,
  lists: ListPayload[]
): Promise<void> {
  for (const l of lists) {
    if (l.ownerId !== uid) continue;
    await setDoc(listDoc(l.id), normalizeList(l), { merge: true });
  }
}
