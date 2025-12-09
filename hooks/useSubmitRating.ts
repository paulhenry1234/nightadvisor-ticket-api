// hooks/useSubmitRating.ts
import * as Haptics from "expo-haptics";
import { Dispatch, SetStateAction, useCallback } from "react";
import { Alert } from "react-native";
import { submitRating as submitRatingDB } from "../firebase/ratings";

import {
  addClubToList,
  removeClubFromList,
  type ListPayload,
} from "../firebase/lists";

/* ============================================================================
   TYPES
============================================================================ */

export type SubmitPlace = {
  place_id: string;
  name: string;
  formatted_address?: string;
  rating?: number; // google rating
};

/* ============================================================================
   MAIN HOOK
============================================================================ */

export function useSubmitRating({
  userId,
  visitedListId,
  userLists,
  toggleInDefaultList,
  setUserLists,
  setVisitedIds,
  ensureVisitedListId,
  loadCustomRating,
}: {
  userId: string | null;
  visitedListId: string | null;
  userLists: ListPayload[];
  toggleInDefaultList: (placeId: string) => void;
  setUserLists: Dispatch<SetStateAction<ListPayload[]>>;
  setVisitedIds: Dispatch<SetStateAction<string[]>>;
  ensureVisitedListId: () => Promise<string>;
  loadCustomRating: (placeId: string) => Promise<void>;
}) {
  /* ==========================================================================
        SUBMIT RATING PRO
     ========================================================================== */

  const submitRating = useCallback(
    async (place: SubmitPlace, value: number) => {
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }

      Haptics.selectionAsync().catch(() => {});

      const placeId = place.place_id;

      try {
        // 1️⃣ enregistrer la note dans Firestore (user + global)
        await submitRatingDB(placeId, userId, value);

        // 2️⃣ s'assurer que la liste VISITED existe
        const listId = visitedListId || (await ensureVisitedListId());

        // 3️⃣ créer / mettre à jour dans la liste VISITED
        const clubPayload = {
          id: placeId,
          placeId: placeId,
          name: place.name,
          city: place.formatted_address || "",
          image: "",
          myRating: value,
          globalRating: place.rating || 0,
        };

        await addClubToList(userId, listId, clubPayload);

        // 4️⃣ mettre à jour local state
        setVisitedIds((prev: string[]) =>
          prev.includes(placeId) ? prev : [...prev, placeId]
        );

        setUserLists((prev) =>
          prev.map((l) => {
            if (l.id !== listId) return l;
            const cleaned = (l.clubs ?? []).filter(
              (c) => (c.placeId || c.id) !== placeId
            );
            return {
              ...l,
              clubs: [...cleaned, clubPayload],
            };
          })
        );

        // 5️⃣ synchro ForYou
        toggleInDefaultList(placeId);

        // 6️⃣ rafraîchir la moyenne NightAdvisor
        await loadCustomRating(placeId);

        // 7️⃣ haptics pro
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
          () => {}
        );
      } catch (e) {
        console.log("submitRating error", e);
      }
    },
    [
      userId,
      visitedListId,
      userLists,
      toggleInDefaultList,
      setUserLists,
      setVisitedIds,
      ensureVisitedListId,
      loadCustomRating,
    ]
  );

  /* ==========================================================================
        TOGGLE VISITED (sans rating)
     ========================================================================== */

  const toggleVisited = useCallback(
    async (place: SubmitPlace) => {
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }

      const placeId = place.place_id;

      const isVisited = userLists
        .find((l) => l.id === visitedListId)
        ?.clubs?.some((c: any) => (c.placeId || c.id) === placeId);

      if (!visitedListId) {
        await ensureVisitedListId();
      }

      const listId = visitedListId || (await ensureVisitedListId());

      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

        if (isVisited) {
          // remove
          await removeClubFromList(userId, listId, placeId);

          setVisitedIds((prev) =>
            prev.filter((id) => id !== placeId)
          );

          setUserLists((prev) =>
            prev.map((l) => {
              if (l.id !== listId) return l;
              return {
                ...l,
                clubs: (l.clubs ?? []).filter(
                  (c) => (c.placeId || c.id) !== placeId
                ),
              };
            })
          );
        } else {
          // add (with rating 0)
          const clubPayload = {
            id: placeId,
            placeId,
            name: place.name,
            city: place.formatted_address || "",
            image: "",
            myRating: 0,
            globalRating: place.rating || 0,
          };

          await addClubToList(userId, listId, clubPayload);

          setVisitedIds((prev) =>
            prev.includes(placeId) ? prev : [...prev, placeId]
          );

          setUserLists((prev) =>
            prev.map((l) => {
              if (l.id !== listId) return l;
              const cleaned = (l.clubs ?? []).filter(
                (c) => (c.placeId || c.id) !== placeId
              );
              return {
                ...l,
                clubs: [...cleaned, clubPayload],
              };
            })
          );
        }

        // synchro ForYou
        toggleInDefaultList(placeId);

        // reload rating (case remove)
        await loadCustomRating(placeId);
      } catch (e) {
        console.log("toggleVisited error:", e);
      }
    },
    [
      userId,
      visitedListId,
      toggleInDefaultList,
      userLists,
      setUserLists,
      setVisitedIds,
      ensureVisitedListId,
      loadCustomRating,
    ]
  );

  /* ==========================================================================
        RETURN
     ========================================================================== */

  return {
    submitRating,
    toggleVisited,
  };
}
