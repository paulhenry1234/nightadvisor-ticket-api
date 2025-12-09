// firebase/reviews.ts
// Gestion des reviews stockées dans : clubs/{clubId}/reviews/{reviewId}

import {
    addDoc,
    collection,
    collectionGroup,
    deleteDoc,
    doc,
    getDocs,
    limit,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    Timestamp,
    Unsubscribe,
    where,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

/* ============================================================================
   TYPES
============================================================================ */

export type ClubReview = {
  id: string;
  clubId: string;
  userId: string;
  rating: number; // 0–5
  text: string;

  clubName?: string;
  city?: string;
  subRatings?: Record<string, number>;

  createdAt?: Timestamp | Date | null;
  updatedAt?: Timestamp | Date | null;
  visitDate?: Timestamp | Date | null;
};

/* ============================================================================
   HELPERS
============================================================================ */

function toTimestamp(value: Date | Timestamp | null | undefined) {
  if (!value) return null;
  if (value instanceof Timestamp) return value;
  return Timestamp.fromDate(value as Date);
}

function mapReviewDoc(snap: any): ClubReview {
  const data = snap.data() || {};
  return {
    id: snap.id,
    clubId: data.clubId ?? "",
    userId: data.userId ?? data.authorId ?? "",
    rating: data.rating ?? 0,
    text: data.text ?? data.content ?? "",

    clubName: data.clubName,
    city: data.city,
    subRatings: (() => {
      if (!data.subRatings || typeof data.subRatings !== "object") {
        return undefined;
      }
      const sanitized = Object.entries(data.subRatings).reduce(
        (acc, [key, value]) => {
          if (typeof value === "number" && value > 0) {
            acc[key] = value;
          }
          return acc;
        },
        {} as Record<string, number>
      );
      return Object.keys(sanitized).length ? sanitized : undefined;
    })(),

    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
    visitDate: data.visitDate ?? null,
  };
}

/* ============================================================================
   CREATE / UPDATE / DELETE
============================================================================ */

/**
 * Crée un nouveau review dans : clubs/{clubId}/reviews/{reviewId}
 */
export async function createClubReview(params: {
  clubId: string;
  userId: string;
  rating: number;
  text: string;
  clubName?: string;
  city?: string;
  subRatings?: Record<string, number>;
  visitDate?: Date | Timestamp | null;
}): Promise<string> {
  const { clubId, userId, rating, text, clubName, city, visitDate } = params;

  const colRef = collection(db, "clubs", clubId, "reviews");
  const payload: any = {
    clubId,
    userId,
    rating,
    text,
    clubName: clubName ?? null,
    city: city ?? null,
    visitDate: toTimestamp(visitDate ?? null),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.subRatings) {
    const saved: Record<string, number> = {};
    Object.entries(params.subRatings).forEach(([key, value]) => {
      if (typeof value === "number" && value > 0) {
        saved[key] = value;
      }
    });
    if (Object.keys(saved).length) {
      payload.subRatings = saved;
    }
  }

  const docRef = await addDoc(colRef, payload);

  return docRef.id;
}

/**
 * Met à jour un review existant.
 */
export async function updateClubReview(
  clubId: string,
  reviewId: string,
  data: Partial<{
    rating: number;
    text: string;
    clubName: string;
    city: string;
    visitDate: Date | Timestamp | null;
  }>
): Promise<void> {
  const docRef = doc(db, "clubs", clubId, "reviews", reviewId);

  const payload: any = {
    ...data,
    updatedAt: serverTimestamp(),
  };

  if (data.visitDate !== undefined) {
    payload.visitDate = toTimestamp(data.visitDate);
  }

  await setDoc(docRef, payload, { merge: true });
}

/**
 * Supprime un review.
 */
export async function deleteClubReview(
  clubId: string,
  reviewId: string
): Promise<void> {
  const docRef = doc(db, "clubs", clubId, "reviews", reviewId);
  await deleteDoc(docRef);
}

/* ============================================================================
   LISTENERS
============================================================================ */

/**
 * Ecoute les reviews d'un club précis, triés du plus récent au plus ancien.
 */
export function listenToClubReviews(
  clubId: string,
  onReviews: (reviews: ClubReview[]) => void,
  onError?: (e: any) => void
): Unsubscribe {
  const colRef = collection(db, "clubs", clubId, "reviews");
  const q = query(colRef, orderBy("createdAt", "desc"));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ClubReview[] = snapshot.docs.map(mapReviewDoc);
      onReviews(list);
    },
    (err) => {
      console.warn("[listenToClubReviews] error", err);
      onError?.(err);
      onReviews([]);
    }
  );
}

/**
 * Récupère tous les reviews d’un user (tous clubs confondus)
 * via un collectionGroup sur "reviews".
 */
export async function getUserReviews(userId: string): Promise<ClubReview[]> {
  const q = query(
    collectionGroup(db, "reviews"),
    where("userId", "==", userId),
    orderBy("createdAt", "desc"),
    limit(100)
  );

  const snap = await getDocs(q);
  return snap.docs.map(mapReviewDoc);
}

/**
 * Ecoute en temps réel les reviews d’un user (tous clubs confondus).
 * Pratique pour l’onglet Friends plus tard.
 */
export function listenToUserReviews(
  userId: string,
  onReviews: (reviews: ClubReview[]) => void,
  onError?: (e: any) => void
): Unsubscribe {
  const q = query(
    collectionGroup(db, "reviews"),
    where("userId", "==", userId),
    orderBy("createdAt", "desc"),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ClubReview[] = snapshot.docs.map(mapReviewDoc);
      onReviews(list);
    },
    (err) => {
      console.warn("[listenToUserReviews] error", err);
      onError?.(err);
      onReviews([]);
    }
  );
}
