// firebase/ratings.ts
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "./firebaseConfig";

/* ============================================================================
   TYPES
============================================================================ */

type FirestoreRating = {
  userId: string;
  rating: number;
  createdAt: any;
  updatedAt: any;
};

type PlaceRatingDoc = {
  ratings: Record<string, FirestoreRating>;
  avg: number;
  sum: number;
  count: number;
  updatedAt: any;
};

/* ============================================================================
   HELPERS
============================================================================ */

const safeNumber = (value: any): number =>
  typeof value === "number" && !Number.isNaN(value) ? value : 0;

/* ============================================================================
   SUBMIT RATING
============================================================================ */

export async function submitRating(
  placeId: string,
  userId: string,
  rating: number
) {
  if (!placeId || !userId) {
    throw new Error("Missing placeId or userId");
  }
  if (typeof rating !== "number" || rating < 0 || rating > 5) {
    throw new Error("Invalid rating");
  }

  const ref = doc(db, "placeRatings", placeId);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    const createdAt = serverTimestamp();
    const payload: PlaceRatingDoc = {
      ratings: {
        [userId]: {
          userId,
          rating,
          createdAt,
          updatedAt: createdAt,
        },
      },
      avg: rating,
      sum: rating,
      count: 1,
      updatedAt: createdAt,
    };
    await setDoc(ref, payload);
    return { average: rating, count: 1 };
  }

  const data = snap.data() as PlaceRatingDoc;
  const existing = data?.ratings?.[userId];
  const oldRating = existing ? safeNumber(existing.rating) : 0;
  const hadRated = Boolean(existing);

  let newSum = safeNumber(data.sum);
  let newCount = safeNumber(data.count);

  if (hadRated) {
    newSum = newSum - oldRating + rating;
  } else {
    newSum += rating;
    newCount += 1;
  }

  const newAvg = newCount === 0 ? 0 : newSum / newCount;
  const now = serverTimestamp();

  await setDoc(
    ref,
    {
      ratings: {
        ...data.ratings,
        [userId]: {
          userId,
          rating,
          createdAt: hadRated ? existing!.createdAt : now,
          updatedAt: now,
        },
      },
      avg: newAvg,
      sum: newSum,
      count: newCount,
      updatedAt: now,
    },
    { merge: true }
  );

  return { average: newAvg, count: newCount };
}
