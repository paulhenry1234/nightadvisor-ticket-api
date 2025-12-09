// app/localClubDetail.tsx
// NIGHTADVISOR — VERSION STABLE 2025
// Fix complète :
// • bouton Already been persistant (AsyncStorage + Firestore)
// • rating → force visited
// • impossible de retirer visited si rating > 0
// • ForYou sync
// • aucun changement à ton design

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  DeviceEventEmitter,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

// FIREBASE
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";

// JSON locals
import {
  findLocalClubById,
  slugifyCity,
} from "./data/localClubResolver";
import type { LocalClubRecord } from "./data/localClubResolver";
import {
  combineForYouPrefs,
  persistForYouPrefs,
  readLocalForYouPrefs,
} from "./data/forYouPreferences";

// local images
import { IMAGE_PLACEHOLDER, LOCAL_IMAGES } from "./localImages";

// lists helper
import type { ListPayload } from "../firebase/lists";
import {
  addClubToList,
  getUserLists,
  removeClubFromList,
} from "../firebase/lists";

import { toggleFavorite as toggleFavoriteFS } from "../firebase/favorites";

// rating hook
import { usePlaceRating } from "../hooks/usePlaceRating";
import { useLanguage } from "./context/LanguageProvider";

// theme
const COLORS = {
  bg: "#161616",
  surface: "#1D1D1D",
  surfaceElev: "#222222",
  line: "#2A2A2A",
  text: "#F5F5F5",
  textDim: "#C5CBD4",
  textMute: "#848E9C",
  accent: "#8A2BE2",
  danger: "#F97373",
};
const BLUE_VISITED = "#3B82F6";
const GOOGLE_PLACES_API_KEY: string | undefined =
  (Constants.expoConfig?.extra?.GOOGLE_PLACES_KEY as string | undefined) ||
  ((Constants as any).manifest?.extra?.GOOGLE_PLACES_KEY as string | undefined);

// combine all JSON
type LocalClub = LocalClubRecord;

type FavoriteClubPreview = {
  id: string;
  name: string;
  city?: string;
  address?: string;
  source?: "local" | "google";
};
const sanitizeFavoriteClubs = (value: any): FavoriteClubPreview[] => {
  if (!Array.isArray(value)) return [];
  const cleaned: FavoriteClubPreview[] = [];
  value.forEach((entry: any) => {
    if (!entry || typeof entry !== "object") return;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (!id) return;
    cleaned.push({
      id,
      name:
        typeof entry.name === "string" && entry.name.trim().length > 0
          ? entry.name
          : "Favorite club",
      city:
        typeof entry.city === "string" && entry.city.trim().length > 0
          ? entry.city
          : undefined,
      address:
        typeof entry.address === "string" ? entry.address : undefined,
      source: entry.source === "local" ? "local" : "google",
    });
  });
  return cleaned;
};

const buildFavoritePreviewFromClub = (
  club: LocalClub
): FavoriteClubPreview => ({
  id: club.id,
  name: club.name,
  city: club.city,
  address: club.address,
  source: "local",
});

// simple readonly star
const StarRating = ({
  rating,
  size = 16,
}: {
  rating?: number;
  size?: number;
}) => {
  if (!rating || rating <= 0) return null;
  const r = Math.round(rating * 2) / 2;
  return (
    <View style={{ flexDirection: "row" }}>
      {[1, 2, 3, 4, 5].map((i) => {
        let icon: any = "star-outline";
        if (r >= i) icon = "star";
        else if (r >= i - 0.5) icon = "star-half";
        return (
          <Ionicons
            key={i}
            name={icon}
            size={size}
            color="#FBBF24"
            style={{ marginRight: i !== 5 ? 2 : 0 }}
          />
        );
      })}
    </View>
  );
};

// user interactive stars
const InteractiveStarRow = ({
  value,
  onChange,
  size = 28,
  colorActive = "#22c55e",
  colorInactive = COLORS.textMute,
}: {
  value: number;
  onChange: (next: number) => void;
  size?: number;
  colorActive?: string;
  colorInactive?: string;
}) => {
  const v = value || 0;
  const icon = (i: number) =>
    v >= i ? "star" : v >= i - 0.5 ? "star-half" : "star-outline";

  const press = (i: number) => {
    let next = i;
    if (v === i) next = i - 0.5;
    else if (v === i - 0.5) next = 0;
    onChange(next);
  };

  return (
    <View style={{ flexDirection: "row" }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} onPress={() => press(i)} style={{ padding: 3 }}>
          <Ionicons
            name={icon(i)}
            size={size}
            color={v >= i - 0.5 ? colorActive : colorInactive}
          />
        </Pressable>
      ))}
    </View>
  );
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// local image helper
const getLocalImage = (club: LocalClub | null) => {
  if (!club) return { uri: IMAGE_PLACEHOLDER };
  const local = LOCAL_IMAGES[club.id];
  return local ? local : { uri: IMAGE_PLACEHOLDER };
};

/* ----------------------------------------------------------
   LOCAL PERSISTENCE (AsyncStorage) pour visited/rating
---------------------------------------------------------- */

type LocalClubState = {
  visited: boolean;
  rating: number;
};

async function loadLocalClubState(id: string): Promise<LocalClubState> {
  try {
    const raw = await AsyncStorage.getItem("na_club_state_" + id);
    if (!raw) return { visited: false, rating: 0 };
    const parsed = JSON.parse(raw);
    return {
      visited: !!parsed.visited,
      rating: typeof parsed.rating === "number" ? parsed.rating : 0,
    };
  } catch (e) {
    console.log("loadLocalClubState error", e);
    return { visited: false, rating: 0 };
  }
}

async function saveLocalClubState(id: string, partial: Partial<LocalClubState>) {
  try {
    const current = await loadLocalClubState(id);
    const next = { ...current, ...partial };
    await AsyncStorage.setItem("na_club_state_" + id, JSON.stringify(next));
  } catch (e) {
    console.log("saveLocalClubState error", e);
  }
}

/* ----------------------------------------------------------
   MAIN COMPONENT
---------------------------------------------------------- */
export default function LocalClubDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const resolvedId =
    (typeof params.localId === "string" && params.localId) ||
    (typeof params.placeId === "string" && params.placeId) ||
    (typeof params.id === "string" && params.id) ||
    "";

  const club = useMemo(() => findLocalClubById(resolvedId), [resolvedId]);
  const { t, translateLiteral } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );

  // user
  const [userId, setUserId] = useState<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);
  const [userDisplayName, setUserDisplayName] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoriteMeta, setFavoriteMeta] = useState<FavoriteClubPreview[]>([]);
  const [todoList, setTodoList] = useState<string[]>([]);
  const [userLists, setUserLists] = useState<ListPayload[]>([]);

  const [visitedListId, setVisitedListId] = useState<string | null>(null);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [forceVisited, setForceVisited] = useState(false);
  const [isProcessingVisited, setIsProcessingVisited] = useState(false);

  // PERSISTANCE LOCALE
  const [localVisited, setLocalVisited] = useState(false);

  const [actionsOpen, setActionsOpen] = useState(false);
  const [listModalOpen, setListModalOpen] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);

  // REVIEWS
  const [reviews, setReviews] = useState<any[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(true);
  const [newReviewText, setNewReviewText] = useState("");
  const [googleReviews, setGoogleReviews] = useState<any[]>([]);
  const [isLoadingGoogleReviews, setIsLoadingGoogleReviews] = useState(false);
  const [googleReviewsError, setGoogleReviewsError] = useState<string | null>(
    null
  );
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);

  // anim
  const heartScale = useRef(new Animated.Value(1)).current;

  // LOAD USER DATA
  const loadUserData = useCallback(async (uid: string) => {
    try {
      const snap = await getDoc(doc(db, "users", uid));
      if (snap.exists()) {
        const d = snap.data() as any;
        setFavorites(Array.isArray(d.favorites) ? d.favorites : []);
        setTodoList(Array.isArray(d.defaultList) ? d.defaultList : []);
        setUserDisplayName(
          typeof d.displayName === "string" ? d.displayName : null
        );
        setFavoriteMeta(sanitizeFavoriteClubs(d.favoriteClubs));
      } else {
        setFavoriteMeta([]);
      }
      const lists = await getUserLists(uid);
      setUserLists(lists);

      const visited = lists.find(
        (l) =>
          l.kind === "visited" ||
          (typeof l.title === "string" && l.title.toLowerCase() === "visited")
      );
      if (visited) {
        setVisitedListId(visited.id);
        setVisitedIds(
          Array.isArray((visited as any).clubs)
            ? (visited as any).clubs.map((c: any) => c.id || c.placeId)
            : []
        );
      }
    } catch (e) {
      console.log("loadUserData error:", e);
    }
  }, []);

  const ensureUserIdentity = useCallback(async () => {
    if (userIdRef.current) return userIdRef.current;
    let local = await AsyncStorage.getItem("na_device_id");
    if (!local) {
      local = `user_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2)}`;
      await AsyncStorage.setItem("na_device_id", local);
    }
    userIdRef.current = local;
    setUserId(local);
    loadUserData(local);
    return local;
  }, [loadUserData]);

  // AUTH OR DEVICE
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fb) => {
      let uid = "";
      if (fb) uid = fb.uid;
      else {
        let local = await AsyncStorage.getItem("na_device_id");
        if (!local) {
          local = "user_" + Date.now().toString(36);
          await AsyncStorage.setItem("na_device_id", local);
        }
        uid = local;
      }
      setUserId(uid);
      loadUserData(uid);
    });
    return () => unsub();
  }, [loadUserData]);

  // SYNC visited button de Firestore
  useEffect(() => {
    if (!club) return;
    setForceVisited(visitedIds.includes(club.id));
  }, [visitedIds, club]);

  // LOAD LOCAL STATE
  useEffect(() => {
    if (!club) return;
    (async () => {
      const saved = await loadLocalClubState(club.id);
      setLocalVisited(saved.visited);
    })();
  }, [club]);

  /* ----------------------------------------------------------
     FAVORITE
  ---------------------------------------------------------- */
  /* ----------------------------------------------------------
     FAVORITE — FIX COMPLET FIRESTORE
---------------------------------------------------------- */
const toggleFavorite = async (id: string) => {
  if (!userId || !club) return;

  try {
    // 🔥 utilise maintenant Firebase/favorites.ts
    const updatedFavs = await toggleFavoriteFS(userId, id);

    // Met à jour l'état local pour l'UI
    setFavorites(updatedFavs);

    const metaMap = new Map<string, FavoriteClubPreview>();
    favoriteMeta.forEach((entry) => {
      if (updatedFavs.includes(entry.id)) {
        metaMap.set(entry.id, entry);
      }
    });
    if (updatedFavs.includes(id)) {
      metaMap.set(id, buildFavoritePreviewFromClub(club));
    }
    const nextMeta = updatedFavs
      .map((favId) => metaMap.get(favId))
      .filter((entry): entry is FavoriteClubPreview => Boolean(entry));

    setFavoriteMeta(nextMeta);
    await setDoc(
      doc(db, "users", userId),
      { favoriteClubs: nextMeta },
      { merge: true }
    );

    // Animation cœur
    Animated.sequence([
      Animated.spring(heartScale, {
        toValue: 1.25,
        useNativeDriver: true,
      }),
      Animated.spring(heartScale, {
        toValue: 1,
        useNativeDriver: true,
      }),
    ]).start();

    // Mise à jour globale (Profil, Search, etc)
    DeviceEventEmitter.emit("na_global_update");
  } catch (err: any) {
    console.log("toggleFavorite error :", err);
  }
};

  const handleLikePressIn = () => {
    Animated.spring(likePressScale, {
      toValue: 0.94,
      useNativeDriver: true,
      speed: 20,
      bounciness: 0,
    }).start();
  };

  const handleLikePressOut = () => {
    Animated.spring(likePressScale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 20,
      bounciness: 0,
    }).start();
  };

  const handleLikePress = () => {
    if (!club) return;
    likeRipple.setValue(0);
    Animated.timing(likeRipple, {
      toValue: 1,
      duration: 550,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => likeRipple.setValue(0));
    toggleFavorite(club.id);
  };

  /* ----------------------------------------------------------
     TODO
  ---------------------------------------------------------- */
  const toggleTodo = (id: string) => {
    if (!userId) return;
    setTodoList((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      setDoc(doc(db, "users", userId), { defaultList: next }, { merge: true });
      DeviceEventEmitter.emit("na_global_update");
      return next;
    });
};

  /* ----------------------------------------------------------
     ForYou prefs
  ---------------------------------------------------------- */
  const updateForYouPreferences = useCallback(
    async (club: LocalClub, rating: number) => {
      try {
        const basePrefs = await readLocalForYouPrefs();
        const prefs = combineForYouPrefs(basePrefs);

        const weight =
          rating >= 4.5
            ? 3
            : rating >= 4
            ? 2
            : rating >= 3
            ? 1
            : rating > 0
            ? 0.5
            : 0.25;

        prefs.cities[club.city.toLowerCase()] =
          (prefs.cities[club.city.toLowerCase()] || 0) + weight;

        const push = (
          bucket: Record<string, number>,
          arr?: Array<string | null | undefined>
        ) => {
          if (!Array.isArray(arr)) return;
          arr.forEach((x) => {
            if (typeof x !== "string") return;
            const k = x.toLowerCase();
            bucket[k] = (bucket[k] || 0) + weight;
          });
        };
        push(prefs.music, club.tags?.music);
        push(prefs.clientele, club.tags?.clientele);
        push(prefs.vibe, club.tags?.vibe);

        if (!prefs.visitedClubIds.includes(club.id))
          prefs.visitedClubIds.push(club.id);

        prefs.lastVisited = {
          clubId: club.id,
          cityKey: club.cityKey || slugifyCity(club.city),
          cityName: club.city,
        };

        await persistForYouPrefs(prefs, auth.currentUser?.uid ?? null);
        DeviceEventEmitter.emit("na_global_update");
      } catch (e) {
        console.log("updateForYouPreferences", e);
      }
    },
    []
  );

  /* ----------------------------------------------------------
     ENSURE VISITED LIST EXISTS
  ---------------------------------------------------------- */
  const ensureVisitedListId = useCallback(
    async (overrideUserId?: string | null) => {
      const activeUser = overrideUserId || userId || (await ensureUserIdentity());
      if (!activeUser) return null;
      if (visitedListId) return visitedListId;

      const lists = await getUserLists(activeUser);
      setUserLists(lists);
      const visited = lists.find((l) => l.kind === "visited");
      if (visited) {
        setVisitedListId(visited.id);
        return visited.id;
      }
      return null;
    },
    [visitedListId, userId, ensureUserIdentity]
  );

  /* ----------------------------------------------------------
     UPSERT VISITED — ALWAYS when rating OU bouton
  ---------------------------------------------------------- */
  const upsertVisitedClub = async (
    club: LocalClub,
    rating: number,
    overrideUserId?: string | null
  ) => {
    const activeUser =
      overrideUserId || userId || (await ensureUserIdentity());
    if (!activeUser) return;

    // Local
    await saveLocalClubState(club.id, { visited: true, rating });
    setLocalVisited(true);

    // Firestore list
    const listId = await ensureVisitedListId(activeUser);
    if (!listId) return;

    const payload = {
      id: club.id,
      placeId: club.id,
      name: club.name,
      city: club.city,
      image: "",
      myRating: rating,
      globalRating: club.rating || 0,
    };

    await addClubToList(activeUser, listId, payload);
    if (!visitedIds.includes(club.id)) {
      setVisitedIds((prev) => [...prev, club.id]);
    }
    setForceVisited(true);

    DeviceEventEmitter.emit("na_global_update");
  };

  /* ----------------------------------------------------------
     REMOVE VISITED — only allowed if rating = 0
  ---------------------------------------------------------- */
  const removeVisitedClub = async (id: string) => {
    const activeUser = userId || (await ensureUserIdentity());
    if (!activeUser || !visitedListId) return;

    // Local
    await saveLocalClubState(id, { visited: false, rating: 0 });
    setLocalVisited(false);

    // Firestore
    await removeClubFromList(activeUser, visitedListId, id);
    setVisitedIds((prev) => prev.filter((x) => x !== id));
    setForceVisited(false);

    DeviceEventEmitter.emit("na_global_update");
  };

  /* ----------------------------------------------------------
     RATING HOOK
  ---------------------------------------------------------- */
  const { average, count, myRating, rate, isSubmitting } =
    usePlaceRating(resolvedId, userId);

  const handleRate = async (value: number) => {
    if (!club) return;
    const activeUser = await ensureUserIdentity();
    if (!activeUser) return;
    await rate(value, activeUser);

    // Toujours marquer comme visited
    await upsertVisitedClub(club, value, activeUser);
    await updateForYouPreferences(club, value);
  };

  /* ----------------------------------------------------------
     REVIEWS LISTENER
  ---------------------------------------------------------- */
  useEffect(() => {
    if (!resolvedId) return;
    const ref = collection(db, "clubs", resolvedId, "reviews");
    const q = query(ref, orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setReviews(
        snap.docs.map((d) => ({
          id: d.id,
          ...d.data(),
          createdAt: d.data().createdAt?.toDate() || null,
        }))
      );
      setIsLoadingReviews(false);
    });
    return () => unsub();
  }, [resolvedId]);

  /* ----------------------------------------------------------
     GOOGLE REVIEWS FETCH
  ---------------------------------------------------------- */
  useEffect(() => {
    if (!GOOGLE_PLACES_API_KEY || !club?.id) {
      setGoogleReviews([]);
      return;
    }
    const placeResource = club.id.startsWith("places/")
      ? club.id
      : `places/${club.id}`;

    let cancelled = false;

    const loadGoogleReviews = async () => {
      setIsLoadingGoogleReviews(true);
      try {
        const fields =
          "reviews.authorAttribution.displayName,reviews.rating,reviews.text,reviews.relativePublishTimeDescription";
        const res = await fetch(
          `https://places.googleapis.com/v1/${placeResource}?languageCode=en&reviewsSort=NEWEST`,
          {
            headers: {
              "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
              "X-Goog-FieldMask": fields,
            },
          }
        );
        const data = await res.json();
        if (cancelled) return;

        if (res.ok && Array.isArray(data.reviews)) {
          const normalized = data.reviews
            .map((rev: any, idx: number) => ({
              id: rev.name || `${club.id}_${idx}`,
              author:
                rev.authorAttribution?.displayName || "Google user",
              rating: rev.rating,
              text:
                rev.text?.text ||
                rev.originalText?.text ||
                "",
              relativeTime:
                rev.relativePublishTimeDescription || null,
            }))
            .filter((rev: any) => rev.text || rev.rating);
          setGoogleReviews(normalized.slice(0, 4));
          setGoogleReviewsError(null);
        } else {
          setGoogleReviews([]);
          setGoogleReviewsError(
            data.error?.message || "No Google reviews available."
          );
        }
      } catch (e: any) {
        if (!cancelled) {
          setGoogleReviews([]);
          setGoogleReviewsError(e.message || "Unable to load Google reviews.");
        }
      } finally {
        if (!cancelled) {
          setIsLoadingGoogleReviews(false);
        }
      }
    };

    loadGoogleReviews();

    return () => {
      cancelled = true;
    };
  }, [club?.id, GOOGLE_PLACES_API_KEY]);

  /* ----------------------------------------------------------
     SUBMIT REVIEW
  ---------------------------------------------------------- */
  const submitReview = async () => {
    if (!club) return;
    const activeUser = await ensureUserIdentity();
    if (!activeUser) return;
    const attachedRating =
      typeof myRating === "number" && myRating > 0 ? myRating : null;
    const ref = collection(db, "clubs", club.id, "reviews");
    await addDoc(ref, {
      userId: activeUser,
      displayName: userDisplayName,
      rating: attachedRating,
      text: newReviewText,
      createdAt: serverTimestamp(),
    });

    setNewReviewText("");
    setReviewModalOpen(false);
  };

  const deleteReview = useCallback(
    async (reviewId: string, authorId?: string | null) => {
      if (!resolvedId || !reviewId) return;
      const activeUser = await ensureUserIdentity();
      if (!activeUser) return;
      if (authorId && activeUser !== authorId) {
        Alert.alert("NightAdvisor", "You can only delete your own review.");
        return;
      }
      try {
        setDeletingReviewId(reviewId);
        await deleteDoc(
          doc(db, "clubs", resolvedId, "reviews", reviewId)
        );
      } catch (e) {
        console.log("delete review error", e);
        Alert.alert("Error", "Unable to delete this review.");
      } finally {
        setDeletingReviewId(null);
      }
    },
    [resolvedId, ensureUserIdentity]
  );

  const confirmDeleteReview = useCallback(
    (reviewId: string, authorId?: string | null) => {
      Alert.alert("Delete review", "Remove this review forever?", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteReview(reviewId, authorId),
        },
      ]);
    },
    [deleteReview]
  );

  /* ----------------------------------------------------------
     RENDER START
  ---------------------------------------------------------- */
  if (!club) {
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={22} color={COLORS.text} />
          </Pressable>
          <Text style={styles.headerTitle}>Club</Text>
          <View style={{ width: 22 }} />
        </View>
        <View
          style={{ flex: 1, justifyContent: "center", alignItems: "center" }}
        >
          <Text style={{ color: COLORS.textMute }}>Club not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const imageSource = getLocalImage(club);

  // 🔥 isVisited = Firestore list OU local state
  const isVisited = forceVisited || localVisited;

  const isFav = favorites.includes(club.id);
  const likeHighlight = useRef(new Animated.Value(isFav ? 1 : 0)).current;
  const likePressScale = useRef(new Animated.Value(1)).current;
  const likeRipple = useRef(new Animated.Value(0)).current;
  const combinedLikeScale = useMemo(
    () => Animated.multiply(heartScale, likePressScale),
    [heartScale, likePressScale]
  );

  useEffect(() => {
    Animated.timing(likeHighlight, {
      toValue: isFav ? 1 : 0,
      duration: 260,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();
  }, [isFav, likeHighlight]);

  const likeBackground = likeHighlight.interpolate({
    inputRange: [0, 1],
    outputRange: ["rgba(20,20,26,0.95)", "rgba(54,18,33,1)"],
  });
  const likeBorder = likeHighlight.interpolate({
    inputRange: [0, 1],
    outputRange: ["rgba(40,39,53,0.8)", "rgba(119,51,84,0.95)"],
  });
  const likeTextColor = likeHighlight.interpolate({
    inputRange: [0, 1],
    outputRange: [COLORS.text, COLORS.danger],
  });
  const likeRippleStyle = {
    opacity: likeRipple.interpolate({
      inputRange: [0, 1],
      outputRange: [0.35, 0],
    }),
    transform: [
      {
        scale: likeRipple.interpolate({
          inputRange: [0, 1],
          outputRange: [0.7, 1.45],
        }),
      },
    ],
  };
  const inTodo = todoList.includes(club.id);
  const detailData = club.details;
  const detailRows = [
    detailData?.hours && {
      label: t("club.detail.hours", "Opening hours"),
      value: detailData.hours,
    },
    detailData?.estimatedPrice && {
      label: t("club.detail.price", "Estimated price"),
      value: detailData.estimatedPrice,
    },
    detailData?.ambiance && {
      label: t("club.detail.ambiance", "Ambiance"),
      value: detailData.ambiance,
    },
    detailData?.averageAttendance && {
      label: t("club.detail.attendance", "Average attendance"),
      value: detailData.averageAttendance,
    },
  ].filter(
    (item): item is { label: string; value: string } => Boolean(item)
  );

  /* ----------------------------------------------------------
     TOGGLE ALREADY BEEN BUTTON
  ---------------------------------------------------------- */
  const handleToggleVisitedMain = async () => {
    if (!club) return;
    if (isProcessingVisited) return;

    setIsProcessingVisited(true);
    try {
      if (isVisited) {
        // Si une note existe → impossible de retirer
        if (myRating > 0) {
          Alert.alert(
            "NightAdvisor",
            t(
              "club.alerts.ratingLock",
              "You rated this club. Remove your rating first to unmark it."
            )
          );
        } else {
          await removeVisitedClub(club.id);
        }
      } else {
        const rating = myRating || 0;
        const activeUser = await ensureUserIdentity();
        if (!activeUser) return;
        await upsertVisitedClub(club, rating, activeUser);
        await updateForYouPreferences(club, rating);
      }
    } finally {
      setIsProcessingVisited(false);
    }
  };

  /* ----------------------------------------------------------
     MAIN RENDER
  ---------------------------------------------------------- */
  return (
    <SafeAreaView style={styles.root}>
      {/* HEADER */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text numberOfLines={1} style={styles.headerTitle}>
          {club.name}
        </Text>
        <Pressable onPress={() => setActionsOpen(true)}>
          <Ionicons name="ellipsis-horizontal" size={22} color={COLORS.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 200 }}>
        {/* IMAGE */}
        <Image source={imageSource} style={styles.detailImage} />

        <View style={{ paddingHorizontal: 16, paddingTop: 18 }}>
          {/* NAME */}
          <Text style={styles.detailName}>{club.name}</Text>

          {/* ADDRESS */}
          <View style={[styles.row, { marginTop: 8 }]}>
            <Ionicons
              name="location-outline"
              size={16}
              color={COLORS.textMute}
            />
            <Text style={styles.addressText}>{club.address}</Text>

            <Pressable
              style={styles.routeBtn}
              onPress={() =>
                Linking.openURL(
                  `https://www.google.com/maps/dir/?api=1&destination=${club.lat},${club.lng}`
                )
              }
            >
              <Ionicons
                name="navigate-outline"
                size={14}
                color={COLORS.text}
              />
              <Text style={styles.routeBtnText}>
                {t("club.actions.route", "Route")}
              </Text>
            </Pressable>
          </View>

          {/* MAIN ACTION BUTTONS */}
          <View style={styles.mainActionsRow}>
            {/* ALREADY BEEN */}
            <Pressable
              style={[
                styles.mainActionPill,
                isVisited && { backgroundColor: "#0F172A" },
                isProcessingVisited && { opacity: 0.6 },
              ]}
              onPress={handleToggleVisitedMain}
            >
              <Ionicons
                name={isVisited ? "eye" : "eye-outline"}
                size={18}
                color={isVisited ? BLUE_VISITED : COLORS.text}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.mainActionText,
                  isVisited && { color: BLUE_VISITED },
                ]}
              >
                {t("club.actions.alreadyBeen", "Already been")}
              </Text>
            </Pressable>

            {/* LIKE */}
            <Animated.View
              style={{ transform: [{ scale: combinedLikeScale }], flex: 1 }}
            >
              <AnimatedPressable
                style={[
                  styles.mainActionPill,
                  { marginHorizontal: 4 },
                  {
                    backgroundColor: likeBackground,
                    borderColor: likeBorder,
                    borderWidth: StyleSheet.hairlineWidth,
                  },
                ]}
                onPress={handleLikePress}
                onPressIn={handleLikePressIn}
                onPressOut={handleLikePressOut}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.likeRippleOverlay,
                    likeRippleStyle,
                    { backgroundColor: `${COLORS.danger}22` },
                  ]}
                />
                <Ionicons
                  name={isFav ? "heart" : "heart-outline"}
                  size={18}
                  color={isFav ? COLORS.danger : COLORS.text}
                  style={{ marginRight: 6 }}
                />
                <Animated.Text
                  style={[styles.mainActionText, { color: likeTextColor }]}
                >
                  {t("club.actions.like", "Like")}
                </Animated.Text>
              </AnimatedPressable>
            </Animated.View>

            {/* TODO */}
            <Pressable
              style={[
                styles.mainActionPill,
                inTodo && { backgroundColor: "#0F172A" },
              ]}
              onPress={() => toggleTodo(club.id)}
            >
              <Ionicons
                name={inTodo ? "time" : "time-outline"}
                size={18}
                color={inTodo ? COLORS.accent : COLORS.text}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.mainActionText,
                  inTodo && { color: COLORS.accent },
                ]}
              >
                {t("club.actions.todo", "To-do list")}
              </Text>
            </Pressable>
          </View>

          {detailData?.tags?.length ? (
            <>
              <Text style={styles.infoHeading}>
                {t("club.detail.tags", "Tags")}
              </Text>
              <View style={styles.tagRow}>
                {detailData.tags.map((tag) => (
                  <View key={tag} style={styles.tagChip}>
                    <Text style={styles.tagText}>{tag}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {detailRows.length > 0 && (
            <View style={styles.infoList}>
              {detailRows.map((row) => (
                <View key={row.label} style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{row.label}</Text>
                  <Text style={styles.infoValue}>{row.value}</Text>
                </View>
              ))}
            </View>
          )}

          {detailData?.highlightReview ? (
            <View style={styles.highlightCard}>
              <Text style={styles.highlightTitle}>
                {t("club.detail.topGoogleComment", "Top Google comment")}
              </Text>
              <Text style={styles.highlightText}>
                {detailData.highlightReview}
              </Text>
            </View>
          ) : null}

          {/* RATING SECTION */}
          <View style={styles.naRatingBox}>
            <Text style={styles.sectionTitle}>NightAdvisor rating</Text>

            <View style={{ flexDirection: "row", marginTop: 8 }}>
              <StarRating rating={average || undefined} size={16} />
              <Text style={styles.naRatingText}>
                {average ? average.toFixed(1) : "New"}
                {count ? ` · ${count} ratings` : ""}
              </Text>
            </View>

            <Text style={styles.sectionLabelSmall}>
              {localize(userId ? "Rate this club" : "Sign in to rate")}
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <InteractiveStarRow
                value={myRating || 0}
                onChange={handleRate}
                size={30}
                colorActive="#22c55e"
                colorInactive={COLORS.textMute}
              />

              {isSubmitting && (
                <ActivityIndicator
                  style={{ marginLeft: 8 }}
                  size="small"
                  color={COLORS.textMute}
                />
              )}
            </View>
          </View>

          {/* ADD TO LIST */}
          <Pressable
            style={styles.addToListButton}
            onPress={() => setListModalOpen(true)}
          >
            <Ionicons
              name="list-circle-outline"
              size={20}
              color={COLORS.text}
            />
            <Text style={styles.addToListText}>{localize("Add to list")}</Text>
          </Pressable>

          {/* ADD REVIEW */}
          <Pressable
            style={styles.addReviewButton}
            onPress={() => setReviewModalOpen(true)}
          >
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={18}
              color={COLORS.text}
            />
            <Text style={styles.addReviewText}>{localize("Add a review")}</Text>
          </Pressable>

          {/* REVIEWS */}
          <Text style={[styles.sectionTitle, { marginTop: 28 }]}>
            {localize("Reviews")}
          </Text>

          {isLoadingReviews ? (
            <ActivityIndicator color={COLORS.textMute} />
          ) : reviews.length === 0 ? (
            <Text style={styles.noReviewText}>
              {localize("No review yet. Be the first to share your experience.")}
            </Text>
          ) : (
            reviews.map((rev) => {
              const isMine = userId && rev.userId === userId;
              return (
                <View key={rev.id} style={styles.reviewCard}>
                  <View style={styles.reviewHeader}>
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text style={styles.reviewAuthor}>
                        {rev.displayName || "NightAdvisor user"}
                      </Text>
                    </View>
                    <View style={styles.reviewMetaRow}>
                      {rev.createdAt && (
                        <Text style={styles.reviewDate}>
                          {rev.createdAt.toLocaleDateString()}
                        </Text>
                      )}
                      {isMine ? (
                        <Pressable
                          hitSlop={8}
                          onPress={() =>
                            confirmDeleteReview(rev.id, rev.userId)
                          }
                          style={styles.reviewDeleteButton}
                        >
                          {deletingReviewId === rev.id ? (
                            <ActivityIndicator
                              size="small"
                              color={COLORS.textMute}
                            />
                          ) : (
                            <Ionicons
                              name="trash-outline"
                              size={16}
                              color={COLORS.textMute}
                            />
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  </View>

                  {rev.rating && <StarRating rating={rev.rating} size={13} />}

                  {rev.text && (
                    <Text style={styles.reviewText}>{rev.text}</Text>
                  )}
                </View>
              );
            })
          )}

          {GOOGLE_PLACES_API_KEY ? (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 28 }]}>
                Google reviews
              </Text>

              <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6 }}>
                <StarRating rating={club.rating} size={16} />
                <Text style={styles.googleSummaryText}>
                  {club.rating?.toFixed(1) ?? "New"}{" "}
                  {club.user_ratings_total
                    ? `(${club.user_ratings_total} reviews)`
                    : ""}
                </Text>
              </View>

              {isLoadingGoogleReviews ? (
                <ActivityIndicator color={COLORS.textMute} />
              ) : googleReviews.length === 0 ? (
                <Text style={styles.noReviewText}>
                  {googleReviewsError || "No Google reviews available."}
                </Text>
              ) : (
                googleReviews.map((rev) => (
                  <View key={rev.id} style={styles.reviewCard}>
                    <View style={styles.reviewHeader}>
                      <View style={{ flex: 1, paddingRight: 12 }}>
                        <Text style={styles.reviewAuthor}>
                          {rev.author}
                        </Text>
                      </View>
                      {rev.relativeTime && (
                        <View style={styles.reviewMetaRow}>
                          <Text style={styles.reviewDate}>
                            {rev.relativeTime}
                          </Text>
                        </View>
                      )}
                    </View>
                    {rev.rating && (
                      <StarRating rating={rev.rating} size={13} />
                    )}
                    {rev.text ? (
                      <Text style={styles.reviewText}>{rev.text}</Text>
                    ) : null}
                    <Text style={styles.googleReviewSource}>
                      via Google
                    </Text>
                  </View>
                ))
              )}
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* ACTION SHEET */}
      <ClubActionsSheet
        club={club}
        isVisited={isVisited}
        isFav={isFav}
        inTodo={inTodo}
        setActionsOpen={setActionsOpen}
        toggleFavorite={toggleFavorite}
        toggleTodo={toggleTodo}
        removeVisitedClub={removeVisitedClub}
        upsertVisitedClub={upsertVisitedClub}
        myRating={myRating}
        handleRate={handleRate}
        updateForYouPreferences={updateForYouPreferences}
        actionsOpen={actionsOpen}
      />

      <ListModal
        open={listModalOpen}
        setOpen={setListModalOpen}
        userLists={userLists}
        userId={userId}
        club={club}
        myRating={myRating}
      />

      <AddReviewModal
        open={reviewModalOpen}
        setOpen={setReviewModalOpen}
        newReviewText={newReviewText}
        setNewReviewText={setNewReviewText}
        submitReview={submitReview}
      />
    </SafeAreaView>
  );
}

/* ----------------------------------------------------------
   ACTION SHEET
---------------------------------------------------------- */
type ClubActionsSheetProps = {
  club: LocalClub;
  isVisited: boolean;
  isFav: boolean;
  inTodo: boolean;
  actionsOpen: boolean;
  setActionsOpen: (open: boolean) => void;
  toggleFavorite: (id: string) => Promise<void> | void;
  toggleTodo: (id: string) => void;
  removeVisitedClub: (id: string) => Promise<void> | void;
  upsertVisitedClub: (
    club: LocalClub,
    rating: number,
    overrideUserId?: string | null
  ) => Promise<void>;
  myRating?: number | null;
  handleRate: (value: number) => Promise<void> | void;
  updateForYouPreferences: (club: LocalClub, rating: number) => Promise<void>;
};

const ClubActionsSheet = ({
  club,
  isVisited,
  isFav,
  inTodo,
  actionsOpen,
  setActionsOpen,
  toggleFavorite,
  toggleTodo,
  removeVisitedClub,
  upsertVisitedClub,
  myRating,
  handleRate,
  updateForYouPreferences,
}: ClubActionsSheetProps) => {
  if (!actionsOpen) return null;

  const toggleVisited = async () => {
    const safeMyRating = typeof myRating === "number" ? myRating : 0;
    if (isVisited) {
      if (safeMyRating > 0) {
        Alert.alert(
          "NightAdvisor",
          "You rated this club. Remove your rating first to unmark it."
        );
        return;
      }
      await removeVisitedClub(club.id);
    } else {
      const rating = safeMyRating;
      await upsertVisitedClub(club, rating);
      await updateForYouPreferences(club, rating);
    }
  };

  return (
    <View style={styles.sheetOverlay}>
      <View style={styles.sheet}>
        <View style={styles.sheetHandle} />

        <Text style={styles.sheetTitle}>{club.name}</Text>

        <Pressable style={styles.actionRow} onPress={toggleVisited}>
          <Text style={styles.actionRowLabel}>
            {isVisited ? "Remove from visited" : "Mark as visited"}
          </Text>
          <Ionicons
            name={isVisited ? "eye" : "eye-outline"}
            size={22}
            color={COLORS.text}
          />
        </Pressable>

        <Pressable
          style={styles.actionRow}
          onPress={() => toggleFavorite(club.id)}
        >
          <Text style={styles.actionRowLabel}>
            {isFav ? "Unlike" : "Like"}
          </Text>
          <Ionicons
            name={isFav ? "heart" : "heart-outline"}
            size={22}
            color={isFav ? COLORS.danger : COLORS.text}
          />
        </Pressable>

        <Pressable
          style={styles.actionRow}
          onPress={() => toggleTodo(club.id)}
        >
          <Text style={styles.actionRowLabel}>
            {inTodo ? "Remove from to-do" : "Add to to-do list"}
          </Text>
          <Ionicons
            name={inTodo ? "time" : "time-outline"}
            size={22}
            color={COLORS.text}
          />
        </Pressable>

        <View style={styles.actionRow}>
          <Text style={styles.actionRowLabel}>Rate</Text>
          <InteractiveStarRow
            value={myRating || 0}
            onChange={handleRate}
            size={22}
            colorActive="#FBBF24"
            colorInactive={COLORS.textMute}
          />
        </View>

        <Pressable
          style={styles.sheetDoneButton}
          onPress={() => setActionsOpen(false)}
        >
          <Text style={styles.sheetDoneText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
};

/* ----------------------------------------------------------
   LIST MODAL
---------------------------------------------------------- */
type ListModalProps = {
  open: boolean;
  setOpen: (open: boolean) => void;
  userLists: ListPayload[];
  userId: string | null;
  club: LocalClub;
  myRating?: number | null;
};

const ListModal = ({
  open,
  setOpen,
  userLists,
  userId,
  club,
  myRating,
}: ListModalProps) => {
  if (!open) return null;

  const addToList = async (listId: string) => {
    if (!userId) return;
    await addClubToList(userId, listId, {
      id: club.id,
      placeId: club.id,
      name: club.name,
      city: club.city,
      image: "",
      myRating: myRating || 0,
      globalRating: club.rating || 0,
    });
    DeviceEventEmitter.emit("na_global_update");
    setOpen(false);
  };

  return (
    <View style={styles.modalOverlay}>
      <View style={styles.modalSheet}>
        <Text style={styles.modalTitle}>Add “{club.name}” to a list</Text>

        {userLists.length === 0 ? (
          <Text style={{ color: COLORS.textMute }}>No lists available.</Text>
        ) : (
          userLists.map((l: ListPayload) => (
            <Pressable
              key={l.id}
              style={styles.modalRow}
              onPress={() => addToList(l.id)}
            >
              <Text style={styles.modalRowText}>{l.title}</Text>
            </Pressable>
          ))
        )}

        <Pressable
          onPress={() => setOpen(false)}
          style={{ paddingVertical: 10 }}
        >
          <Text style={{ color: COLORS.textMute, textAlign: "center" }}>
            Cancel
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

/* ----------------------------------------------------------
   ADD REVIEW MODAL
---------------------------------------------------------- */
type AddReviewModalProps = {
  open: boolean;
  setOpen: (open: boolean) => void;
  newReviewText: string;
  setNewReviewText: (text: string) => void;
  submitReview: () => Promise<void> | void;
};

const AddReviewModal = ({
  open,
  setOpen,
  newReviewText,
  setNewReviewText,
  submitReview,
}: AddReviewModalProps) => {
  const { translateLiteral } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );
  if (!open) return null;

  return (
    <View style={styles.modalOverlay}>
      <KeyboardAvoidingView
        style={styles.modalAvoider}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 70 : 0}
      >
        <View style={styles.modalSheet}>
          <Text style={styles.modalTitle}>{localize("Add a review")}</Text>

          <TextInput
            multiline
            value={newReviewText}
            onChangeText={setNewReviewText}
            placeholder="Share your experience…"
            placeholderTextColor={COLORS.textMute}
            style={styles.reviewInput}
          />

          <Pressable onPress={submitReview} style={styles.publishBtn}>
            <Text style={styles.publishText}>Publish</Text>
          </Pressable>

          <Pressable onPress={() => setOpen(false)}>
            <Text style={styles.cancelText}>
              Cancel
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

/* ----------------------------------------------------------
   STYLES
---------------------------------------------------------- */
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "800",
  },
  detailImage: {
    width: "100%",
    height: 260,
    backgroundColor: COLORS.surface,
  },
  detailName: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: "900",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  addressText: {
    color: COLORS.textDim,
    flex: 1,
    marginLeft: 6,
  },
  routeBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    marginLeft: 10,
  },
  routeBtnText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 12,
  },
  ratingText: {
    color: COLORS.textMute,
    marginLeft: 8,
    fontSize: 13,
  },
  mainActionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 16,
  },
  mainActionPill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    marginHorizontal: 2,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    overflow: "hidden",
  },
  mainActionText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "600",
  },
  likeRippleOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
  },
  naRatingBox: {
    marginTop: 22,
    padding: 16,
    borderRadius: 14,
    backgroundColor: COLORS.surface,
  },
  sectionTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "900",
  },
  sectionLabelSmall: {
    color: COLORS.textMute,
    marginTop: 14,
    marginBottom: 6,
    fontSize: 13,
  },
  infoHeading: {
    color: COLORS.textMute,
    marginTop: 18,
    fontSize: 13,
    fontWeight: "600",
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 8,
  },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
    backgroundColor: COLORS.surface,
    marginRight: 8,
    marginTop: 8,
  },
  tagText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
  },
  infoList: {
    marginTop: 16,
  },
  infoRow: {
    marginTop: 10,
  },
  infoLabel: {
    color: COLORS.textMute,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  infoValue: {
    color: COLORS.text,
    fontSize: 15,
    marginTop: 4,
  },
  highlightCard: {
    marginTop: 20,
    padding: 16,
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
  },
  highlightTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },
  highlightText: {
    color: COLORS.textDim,
    marginTop: 6,
    fontSize: 14,
    lineHeight: 20,
  },
  naRatingText: {
    color: COLORS.textMute,
    marginLeft: 8,
  },
  addToListButton: {
    marginTop: 18,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
  },
  addToListText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 14,
    marginLeft: 8,
  },
  addReviewButton: {
    marginTop: 14,
    backgroundColor: COLORS.surface,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    flexDirection: "row",
    alignItems: "center",
  },
  addReviewText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 14,
    marginLeft: 8,
  },
  noReviewText: {
    color: COLORS.textMute,
    marginTop: 6,
  },
  reviewCard: {
    marginTop: 14,
    paddingBottom: 14,
    borderBottomColor: COLORS.line,
    borderBottomWidth: 1,
  },
  reviewHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  reviewMetaRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  reviewAuthor: {
    color: COLORS.text,
    fontWeight: "700",
  },
  reviewDate: {
    color: COLORS.textMute,
    fontSize: 12,
  },
  reviewDeleteButton: {
    marginLeft: 6,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  reviewText: {
    color: COLORS.textDim,
    marginTop: 6,
    fontSize: 13,
  },
  googleReviewSource: {
    color: COLORS.textMute,
    fontSize: 12,
    marginTop: 6,
    fontStyle: "italic",
  },
  googleSummaryText: {
    marginLeft: 8,
    color: COLORS.textMute,
  },
  sheetOverlay: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#0007",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.surfaceElev,
    padding: 20,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: COLORS.line,
    borderRadius: 999,
    alignSelf: "center",
    marginBottom: 12,
  },
  sheetTitle: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 18,
    textAlign: "center",
    marginBottom: 18,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 14,
  },
  actionRowLabel: {
    color: COLORS.text,
    fontSize: 15,
  },
  sheetDoneButton: {
    marginTop: 20,
    alignSelf: "center",
    paddingVertical: 10,
    paddingHorizontal: 26,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
  },
  sheetDoneText: {
    color: COLORS.text,
    fontWeight: "700",
  },
  modalOverlay: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "#0007",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: COLORS.surfaceElev,
    padding: 20,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  modalAvoider: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalTitle: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 17,
    marginBottom: 12,
  },
  modalRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  modalRowText: {
    color: COLORS.text,
    fontSize: 14,
  },
  reviewInput: {
    minHeight: 80,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    color: COLORS.text,
    textAlignVertical: "top",
  },
  publishBtn: {
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 999,
    alignSelf: "flex-end",
    marginTop: 10,
  },
  publishText: {
    color: COLORS.text,
    fontWeight: "700",
  },
  cancelText: {
    color: COLORS.textMute,
    marginTop: 10,
    textAlign: "center",
    fontSize: 13,
  },
});
