// app/hooks/usePlaceRating.ts
// NIGHTADVISOR — FINAL FIX 2025
// Demi-étoiles + sync global + anti-bug + clubs locaux compatibles

import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { DeviceEventEmitter } from "react-native";
import { db } from "../firebase/firebaseConfig";

export function usePlaceRating(clubId: string, userId: string | null) {
  const [average, setAverage] = useState<number | null>(null);
  const [count, setCount] = useState<number>(0);
  const [myRating, setMyRating] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const userIdRef = useRef<string | null>(userId);

  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);

  /* ============================================================================
     1 — GLOBAL RATING LISTENER (AVG + COUNT)
  ============================================================================ */
  useEffect(() => {
    if (!clubId) return;

    const ref = collection(db, "ratings", clubId, "userRatings");

    const unsub = onSnapshot(ref, (snap) => {
      let total = 0;
      let c = 0;
      snap.forEach((d) => {
        const r = d.data()?.value;
        if (typeof r === "number") {
          total += r;
          c++;
        }
      });

      setCount(c);
      setAverage(c === 0 ? null : Number((total / c).toFixed(2)));
    });

    return () => unsub();
  }, [clubId]);

  /* ============================================================================
     2 — MY RATING LISTENER
  ============================================================================ */
  useEffect(() => {
    if (!clubId || !userId) return;

    const ref = doc(db, "ratings", clubId, "userRatings", userId);

    const unsub = onSnapshot(ref, (snap) => {
      const d = snap.data();
      const val = typeof d?.value === "number" ? d.value : 0;
      setMyRating(val);
    });

    return () => unsub();
  }, [clubId, userId]);

  /* ============================================================================
     3 — RATE (SAFE) — demi étoiles
  ============================================================================ */
  async function rate(value: number, overrideUserId?: string | null) {
    const activeUser = overrideUserId ?? userIdRef.current;
    if (!clubId || !activeUser) return;
    const safeValue = Math.max(0, Math.min(5, value));

    try {
      setIsSubmitting(true);

      const ref = doc(db, "ratings", clubId, "userRatings", activeUser);

      await setDoc(
        ref,
        {
          value: safeValue,
          createdAt: serverTimestamp(),
        },
        { merge: true } // <— IMPORTANT pour créer doc sans erreur
      );

      // Sync global
      DeviceEventEmitter.emit("na_global_update");
      DeviceEventEmitter.emit("na_refresh_all");
    } catch (e) {
      console.log("RATE ERROR:", e);
    }

    setIsSubmitting(false);
  }

  return {
    average,
    count,
    myRating,
    rate,
    isSubmitting,
  };
}
