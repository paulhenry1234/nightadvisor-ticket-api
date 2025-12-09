// /hooks/useClubRatings.ts
import { collection, onSnapshot, query } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "./firebase/firebaseConfig";

export type ClubRatings = {
  avg: number | null;
  count: number;
  ratings: number[];
  loading: boolean;
};

export default function useClubRatings(clubId: string | null | undefined): ClubRatings {
  const [avg, setAvg] = useState<number | null>(null);
  const [count, setCount] = useState<number>(0);
  const [ratings, setRatings] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!clubId) {
      setAvg(null);
      setCount(0);
      setRatings([]);
      setLoading(false);
      return;
    }

    setLoading(true);

    const ref = collection(db, "clubs", clubId, "reviews");
    const q = query(ref);

    const unsub = onSnapshot(
      q,
      (snap) => {
        const values: number[] = [];

        snap.forEach((doc) => {
          const data = doc.data() as any;

          if (typeof data.rating === "number" && !isNaN(data.rating)) {
            values.push(data.rating);
          }
        });

        setRatings(values);
        setCount(values.length);

        if (values.length === 0) {
          setAvg(null);
        } else {
          const sum = values.reduce((a, b) => a + b, 0);
          setAvg(sum / values.length);
        }

        setLoading(false);
      },
      (error) => {
        console.log("useClubRatings snapshot error:", error);
        setAvg(null);
        setCount(0);
        setRatings([]);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [clubId]);

  return { avg, count, ratings, loading };
}
