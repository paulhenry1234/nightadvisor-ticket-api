// firebase/useUserNightData.ts
import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "./firebaseConfig";
import type { ListPayload } from "./lists";
import { getUserLists } from "./lists";

type UserNightData = {
  favorites: string[];
  defaultList: string[];
  userLists: ListPayload[];
  loading: boolean;
};

export function useUserNightData(uid: string | null): UserNightData {
  const [favorites, setFavorites] = useState<string[]>([]);
  const [defaultList, setDefaultList] = useState<string[]>([]);
  const [userLists, setUserLists] = useState<ListPayload[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!uid) {
      setFavorites([]);
      setDefaultList([]);
      setUserLists([]);
      setLoading(false);
      return;
    }

    let unsubUser: (() => void) | undefined;
    let unsubLists: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      setLoading(true);

      // 1) S’assure que les listes par défaut existent ("Clubs" + "To do list")
      try {
        const lists = await getUserLists(uid);
        if (!cancelled) {
          setUserLists(lists);
        }
      } catch (e) {
        console.log("useUserNightData getUserLists error", e);
      }

      // 2) Ecoute temps réel du doc "users/{uid}"
      const userRef = doc(db, "users", uid);
      unsubUser = onSnapshot(
        userRef,
        (snap) => {
          const data = snap.data() as any | undefined;
          setFavorites(
            data && Array.isArray(data.favorites) ? data.favorites : []
          );
          setDefaultList(
            data && Array.isArray(data.defaultList) ? data.defaultList : []
          );
          setLoading(false);
        },
        (err) => {
          console.log("useUserNightData users snapshot error", err);
          setLoading(false);
        }
      );

      // 3) Ecoute temps réel du doc "userLists/{uid}"
      const listsRef = doc(db, "userLists", uid);
      unsubLists = onSnapshot(
        listsRef,
        (snap) => {
          const data = snap.data() as any | undefined;
          const raw = data && Array.isArray(data.lists) ? data.lists : [];
          // on fait confiance à lists.ts pour normaliser/sauvegarder
          setUserLists(raw as ListPayload[]);
        },
        (err) => {
          console.log("useUserNightData userLists snapshot error", err);
        }
      );
    })();

    return () => {
      cancelled = true;
      if (unsubUser) unsubUser();
      if (unsubLists) unsubLists();
    };
  }, [uid]);

  return { favorites, defaultList, userLists, loading };
}
