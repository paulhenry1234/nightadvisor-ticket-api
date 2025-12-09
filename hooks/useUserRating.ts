// hooks/useUserRating.ts
import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "../firebase/firebaseConfig";

/* ============================================================================
   HOOK : récupère la note d’un utilisateur pour un club
============================================================================ */

export function useUserRating(placeId: string | null, userId: string | null) {
  const [rating, setRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!placeId || !userId) {
      setRating(null);
      setLoading(false);
      return;
    }

    const ref = doc(db, "placeRatings", placeId);

    // 🔥 On écoute TOUT le document, mais on ne sort QUE la note user
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setRating(null);
          setLoading(false);
          return;
        }

        const data = snap.data() as any;

        const ratings = data.ratings || {};
        const entry = ratings[userId];

        if (entry && typeof entry.rating === "number") {
          setRating(entry.rating);
        } else {
          setRating(null);
        }

        setLoading(false);
      },
      (err) => {
        console.log("useUserRating error:", err);
        setRating(null);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [placeId, userId]);

  return { rating, loading };
}
