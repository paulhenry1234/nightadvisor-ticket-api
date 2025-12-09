// app/cityBrowse.tsx
// VERSION PRO — City clubs browser + NightAdvisor rating (live + scalable)

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

/* ============================================================================
   REANIMATED (animations pour les cards)
============================================================================ */
import Animated, {
  FadeInUp,
  Layout,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

/* ============================================================================
   FIREBASE
============================================================================ */
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";

/* ============================================================================
   LISTS SYSTEM
============================================================================ */
import type { ListPayload } from "../firebase/lists";
import {
  addClubToList,
  createList,
  getUserLists,
  removeClubFromList,
} from "../firebase/lists";

/* ============================================================================
   LOCAL IMAGES
============================================================================ */
import { IMAGE_PLACEHOLDER, LOCAL_IMAGES } from "./localImages";
import { NativeAdCard } from "../components/ads/NativeAdCard";
import {
  NativeAdSlot,
  injectNativeAds,
  isNativeAdSlot,
} from "./utils/nativeAds";

/* ============================================================================
   NIGHTADVISOR RATING HOOK (global + my rating)
============================================================================ */
import { usePlaceRating } from "../hooks/usePlaceRating";

/* ============================================================================
   CLUB JSON DATA (toutes les villes)
============================================================================ */
import {
  ALL_LOCAL_CLUBS,
  CURATED_CITY_CLUBS,
} from "./data/localClubResolver";
import type { LocalClubRecord } from "./data/localClubResolver";

/* ============================================================================
   TYPES
============================================================================ */
type LocalClub = LocalClubRecord & { image?: string | null };

type SortMode =
  | "popular"
  | "rating"
  | "lowRated"
  | "name"
  | "favorites"
  | "visited";

type ClubReview = {
  id: string;
  userId: string;
  displayName?: string | null;
  rating?: number | null;
  text: string;
  createdAt?: Date | null;
};

/* ============================================================================
   CONSTANTS
============================================================================ */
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
} as const;

const BLUE_VISITED = "#3B82F6";

/* ============================================================================
   HELPERS
============================================================================ */

const normalizeCity = (s?: string) =>
  (s || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const ALL_CLUBS_LIST: LocalClub[] = ALL_LOCAL_CLUBS;
const CITY_CLUBS: Record<string, LocalClub[]> = {
  all: ALL_CLUBS_LIST,
  ...CURATED_CITY_CLUBS,
  "buenos aires": CURATED_CITY_CLUBS.buenosaires || [],
  lisboa: CURATED_CITY_CLUBS.lisbon || [],
  "los angeles": CURATED_CITY_CLUBS.losangeles || [],
  la: CURATED_CITY_CLUBS.losangeles || [],
  "new york": CURATED_CITY_CLUBS.nyc || [],
  newyork: CURATED_CITY_CLUBS.nyc || [],
  roma: CURATED_CITY_CLUBS.rome || [],
};

const SORT_OPTIONS: {
  mode: SortMode;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    mode: "popular",
    title: "Trending now",
    subtitle: "Most reviewed & buzzing",
    icon: "flame-outline",
  },
  {
    mode: "rating",
    title: "Top rated",
    subtitle: "Best Google scores",
    icon: "star-outline",
  },
  {
    mode: "lowRated",
    title: "Less rated",
    subtitle: "Hidden gems & underdogs",
    icon: "trending-down-outline",
  },
  {
    mode: "favorites",
    title: "My favorites first",
    subtitle: "Pinned clubs bubble up",
    icon: "heart-outline",
  },
  {
    mode: "visited",
    title: "Visited first",
    subtitle: "Places you've unlocked",
    icon: "walk-outline",
  },
  {
    mode: "name",
    title: "A → Z",
    subtitle: "Alphabetical order",
    icon: "text-outline",
  },
];

/* ============================================================================
   STAR RATING + DIRECTIONS
============================================================================ */

const StarRating = ({ rating, size = 14 }: { rating?: number; size?: number }) => {
  if (!rating || rating <= 0) return null;
  const rounded = Math.round(rating * 2) / 2;
  const stars = [];

  for (let i = 1; i <= 5; i++) {
    let icon: keyof typeof Ionicons.glyphMap = "star-outline";
    if (rounded >= i) icon = "star";
    else if (rounded >= i - 0.5) icon = "star-half";

    stars.push(
      <Ionicons
        key={i}
        name={icon}
        size={size}
        color="#FBBF24"
        style={{ marginLeft: i === 1 ? 0 : 2 }}
      />
    );
  }

  return <View style={{ flexDirection: "row" }}>{stars}</View>;
};

const openDirections = (lat: number, lng: number) => {
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  Linking.openURL(url);
};

/* ============================================================================
   MAIN SCREEN
============================================================================ */

export default function CityBrowseScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();

  const paramCity =
    typeof params.city === "string" && params.city.trim().length > 0
      ? params.city
      : "";

  const niceCityName =
    paramCity && paramCity.toLowerCase() === "all"
      ? "All clubs"
      : paramCity || "City";

  /* ------------------------------------------------------------------------ */
  /* USER + LISTS + FAVORITES                                                */
  /* ------------------------------------------------------------------------ */

  const [userId, setUserId] = useState<string | null>(null);
  const [userDisplayName, setUserDisplayName] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [defaultList, setDefaultList] = useState<string[]>([]);
  const [userLists, setUserLists] = useState<ListPayload[]>([]);
  const [visitedListId, setVisitedListId] = useState<string | null>(null);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [localVisitedMap, setLocalVisitedMap] = useState<Record<string, boolean>>({});

  const [openListModal, setOpenListModal] = useState(false);
  const [selectedClub, setSelectedClub] = useState<LocalClub | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);

  const [sortMode, setSortMode] = useState<SortMode>("popular");
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [sortSheetVisible, setSortSheetVisible] = useState(false);
  const sortSheetProgress = useSharedValue(0);
  const filterScale = useSharedValue(1);
  const [citySearch, setCitySearch] = useState("");

  const [isLoadingLists, setIsLoadingLists] = useState(false);
  const [newListTitle, setNewListTitle] = useState("");
  const [isCreatingList, setIsCreatingList] = useState(false);

  /* ------------------------------------------------------------------------ */
  /* REVIEWS                                                                 */
  /* ------------------------------------------------------------------------ */

  const [reviews, setReviews] = useState<ClubReview[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [newReviewText, setNewReviewText] = useState("");
  const [newReviewRating, setNewReviewRating] = useState(0);
  const [isPostingReview, setIsPostingReview] = useState(false);

  /* ------------------------------------------------------------------------ */
  /* NIGHTADVISOR RATING HOOK (club sélectionné)                             */
  /* ------------------------------------------------------------------------ */

  const placeIdForRating = selectedClub?.id || "";
  const ratingData = usePlaceRating(placeIdForRating, userId ?? null);
  // ratingData: { average, count, myRating, loading, error, rate }

  /* ------------------------------------------------------------------------ */
  /* SORT SHEET + FILTER BUTTON ANIMATIONS                                   */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    if (sortSheetOpen) {
      setSortSheetVisible(true);
    }

    sortSheetProgress.value = withTiming(sortSheetOpen ? 1 : 0, {
      duration: 220,
    }, (finished) => {
      if (!sortSheetOpen && finished) {
        runOnJS(setSortSheetVisible)(false);
      }
    });
  }, [sortSheetOpen, sortSheetProgress]);

  const filterButtonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: filterScale.value }],
  }));

  const overlayAnimatedStyle = useAnimatedStyle(() => ({
    backgroundColor: `rgba(0,0,0,${0.65 * sortSheetProgress.value})`,
    opacity: sortSheetProgress.value,
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: (1 - sortSheetProgress.value) * 40,
      },
    ],
    opacity: sortSheetProgress.value,
  }));

  const handleFilterPressIn = () => {
    filterScale.value = withSpring(0.94);
  };

  const handleFilterPressOut = () => {
    filterScale.value = withSpring(1);
  };

  const openSortSheet = () => setSortSheetOpen(true);
  const closeSortSheet = () => setSortSheetOpen(false);

  /* ------------------------------------------------------------------------ */
  /* LOAD USER DATA (favorites / defaultList / visited)                      */
  /* ------------------------------------------------------------------------ */

  const loadUserData = useCallback(
    async (uid: string) => {
      setIsLoadingLists(true);

      try {
        const ref = doc(db, "users", uid);
        const snap = await getDoc(ref);

        if (snap.exists()) {
          const data = snap.data() as any;

          setFavorites(Array.isArray(data.favorites) ? data.favorites : []);
          setDefaultList(
            Array.isArray(data.defaultList) ? data.defaultList : []
          );

          setUserDisplayName(
            data.displayName ||
              data.username ||
              data.name ||
              null
          );
        } else {
          setFavorites([]);
          setDefaultList([]);
          setUserDisplayName(null);
        }

        const lists = await getUserLists(uid);
        const finalLists: ListPayload[] = [...lists];

        const requiredTitles = ["To do list", "Club"];
        for (const title of requiredTitles) {
          const exists = finalLists.some(
            (l) =>
              typeof l.title === "string" &&
              l.title.toLowerCase() === title.toLowerCase()
          );
          if (!exists) {
            const id = await createList(uid, {
              title,
              description: "",
              collaborative: false,
              private: false,
            });

            finalLists.push({
              id,
              title,
              description: "",
              collaborative: false,
              private: false,
              clubs: [],
            });
          }
        }

        setUserLists(finalLists);

        const visited = finalLists.find(
          (l: any) =>
            l.kind === "visited" ||
            (typeof l.title === "string" &&
              l.title.toLowerCase() === "visited")
        );

        if (visited) {
          setVisitedListId(visited.id);
          setVisitedIds(
            (visited.clubs || []).map(
              (c: any) => c.placeId || c.id
            )
          );
        } else {
          setVisitedListId(null);
          setVisitedIds([]);
        }
      } catch (e) {
        console.log("cityBrowse loadUserData error", e);
      } finally {
        setIsLoadingLists(false);
      }
    },
    []
  );

  const persistUserData = useCallback(
    async (uid: string, favs: string[], list: string[]) => {
      try {
        const ref = doc(db, "users", uid);
        await setDoc(
          ref,
          {
            favorites: favs,
            defaultList: list,
          },
          { merge: true }
        );
      } catch (e) {
        console.log("persistUserData error", e);
      }
    },
    []
  );

  /* ------------------------------------------------------------------------ */
  /* AUTH & TEMP USER                                                        */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      (async () => {
        let uid: string;

        if (fbUser) {
          uid = fbUser.uid;
        } else {
          let localId = await AsyncStorage.getItem("na_device_id");
          if (!localId) {
            localId = `user_${Date.now().toString(36)}_${Math.random()
              .toString(36)
              .slice(2)}`;
            await AsyncStorage.setItem("na_device_id", localId);
          }
          uid = localId;
        }

        setUserId(uid);
        await loadUserData(uid);
      })().catch((e) => console.log("auth init error", e));
    });

    return () => unsub();
  }, [loadUserData]);

  /* ------------------------------------------------------------------------ */
  /* FAVORITES / DEFAULT LIST                                                */
  /* ------------------------------------------------------------------------ */

  const toggleFavorite = useCallback(
    (clubId: string) => {
      if (!userId) return;

      setFavorites((prev) => {
        let next = prev;

        if (prev.includes(clubId)) {
          next = prev.filter((id) => id !== clubId);
        } else {
          if (prev.length >= 3) {
            Alert.alert("NightAdvisor", "You can only have up to 3 favorites.");
            return prev;
          }
          next = [...prev, clubId];
        }

        void persistUserData(userId, next, defaultList);
        return next;
      });
    },
    [userId, defaultList, persistUserData]
  );

  const toggleInDefaultList = useCallback(
    (clubId: string) => {
      if (!userId) return;

      setDefaultList((prev) => {
        let next: string[];

        if (prev.includes(clubId)) {
          next = prev.filter((id) => id !== clubId);
        } else {
          next = [...prev, clubId];
        }

        void persistUserData(userId, favorites, next);
        return next;
      });
    },
    [userId, favorites, persistUserData]
  );

  /* ------------------------------------------------------------------------ */
  /* VISITED LIST                                                            */
  /* ------------------------------------------------------------------------ */

  const ensureVisitedListId = useCallback(async (): Promise<string> => {
    if (!userId) throw new Error("User not ready");

    if (visitedListId) return visitedListId;

    const existing = userLists.find(
      (l: any) =>
        l.kind === "visited" ||
        (typeof l.title === "string" &&
          l.title.toLowerCase() === "visited")
    );

    if (existing) {
      setVisitedListId(existing.id);
      setVisitedIds(
        (existing.clubs || []).map((c: any) => c.placeId || c.id)
      );
      return existing.id;
    }

    const id = await createList(userId, {
      title: "Visited",
      description: "Clubs you’ve been to",
      collaborative: false,
      private: false,
    });

    const newList: ListPayload = {
      id,
      ownerId: userId,
      title: "Visited",
      description: "Clubs you’ve been to",
      collaborative: false,
      private: false,
      kind: "visited",
      clubs: [],
    };

    setUserLists((prev) => [...prev, newList]);
    setVisitedListId(id);
    return id;
  }, [userId, visitedListId, userLists]);

  const upsertVisitedClub = useCallback(
    async (club: LocalClub, myRating: number) => {
      if (!userId) return;

      const listId = await ensureVisitedListId();
      if (!listId) return;

      const payload = {
        id: club.id,
        placeId: club.id,
        name: club.name,
        city: club.city || niceCityName,
        image: LOCAL_IMAGES[club.id] ? club.id : club.image || IMAGE_PLACEHOLDER,
        myRating,
        globalRating: club.rating || 0,
      };

      await addClubToList(userId, listId, payload);

      setVisitedIds((prev) =>
        prev.includes(club.id) ? prev : [...prev, club.id]
      );
      setLocalVisitedMap((prev) => ({ ...prev, [club.id]: true }));

      setUserLists((prev) =>
        prev.map((l) =>
          l.id !== listId
            ? l
            : {
                ...l,
                clubs: [
                  ...(l.clubs || []).filter(
                    (c) => (c.placeId || c.id) !== club.id
                  ),
                  payload,
                ],
              }
        )
      );
    },
    [userId, ensureVisitedListId, niceCityName]
  );

  const removeVisitedClub = useCallback(
    async (clubId: string) => {
      if (!userId || !visitedListId) return;

      await removeClubFromList(userId, visitedListId, clubId);

      setVisitedIds((prev) => prev.filter((id) => id !== clubId));
      setLocalVisitedMap((prev) => {
        const next = { ...prev };
        next[clubId] = false;
        return next;
      });

      setUserLists((prev) =>
        prev.map((l) =>
          l.id !== visitedListId
            ? l
            : {
                ...l,
                clubs: (l.clubs || []).filter(
                  (c) => (c.placeId || c.id) !== clubId
                ),
              }
        )
      );
    },
    [userId, visitedListId]
  );

  /* ------------------------------------------------------------------------ */
  /* REVIEWS (FireStore subcollection /clubs/{clubId}/reviews)               */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    if (!selectedClub?.id) {
      setReviews([]);
      return;
    }

    setIsLoadingReviews(true);

    const ref = collection(db, "clubs", selectedClub.id, "reviews");
    const qRef = query(ref, orderBy("createdAt", "desc"));

    const unsub = onSnapshot(
      qRef,
      (snap) => {
        const items: ClubReview[] = snap.docs.map((d) => {
          const data = d.data() as any;

          return {
            id: d.id,
            userId: data.userId || "",
            displayName: data.displayName ?? null,
            rating: typeof data.rating === "number" ? data.rating : null,
            text: data.text || "",
            createdAt: data.createdAt?.toDate
              ? data.createdAt.toDate()
              : null,
          };
        });

        setReviews(items);
        setIsLoadingReviews(false);
      },
      (err) => {
        console.log("reviews onSnapshot error", err);
        setIsLoadingReviews(false);
      }
    );

    return () => unsub();
  }, [selectedClub?.id]);

  const submitReview = async () => {
    if (!selectedClub?.id) return;
    if (!userId) {
      Alert.alert("NightAdvisor", "Sign in to write a review.");
      return;
    }

    const text = newReviewText.trim();
    if (!text) return;

    try {
      setIsPostingReview(true);

      await addDoc(
        collection(db, "clubs", selectedClub.id, "reviews"),
        {
          userId,
          displayName: userDisplayName ?? null,
          rating: newReviewRating || null,
          text,
          createdAt: serverTimestamp(),
        }
      );

      // 👉 met à jour aussi la note NightAdvisor globale
      if (newReviewRating > 0 && ratingData.rate) {
        void ratingData.rate(newReviewRating);
      }

      setNewReviewText("");
      setNewReviewRating(0);
      setReviewModalOpen(false);
    } catch (e) {
      console.log("submitReview error", e);
      Alert.alert("Error", "Could not post review.");
    } finally {
      setIsPostingReview(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /* CITY CLUBS + TRI                                                        */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    setCitySearch("");
  }, [paramCity]);

  const cityClubs: LocalClub[] = useMemo(() => {
    const key = normalizeCity(paramCity);
    if (!key) return [];
    return CITY_CLUBS[key] ?? [];
  }, [paramCity]);

  const visitedSet = useMemo(() => {
    const set = new Set<string>(visitedIds);
    Object.entries(localVisitedMap).forEach(([id, val]) => {
      if (val) set.add(id);
      else set.delete(id);
    });
    return set;
  }, [visitedIds, localVisitedMap]);

  useEffect(() => {
    const serverSet = new Set(visitedIds);
    setLocalVisitedMap((prev) => {
      const next = { ...prev };
      let changed = false;

      Object.entries(next).forEach(([clubId, optimistic]) => {
        const serverKnows = serverSet.has(clubId);
        if ((optimistic && serverKnows) || (!optimistic && !serverKnows)) {
          delete next[clubId];
          changed = true;
        }
      });

      return changed ? next : prev;
    });
  }, [visitedIds]);

  const sortedClubs = useMemo(() => {
    const arr = [...cityClubs];

    const sortByName = () =>
      arr.sort((a, b) => a.name.localeCompare(b.name));

    switch (sortMode) {
      case "popular":
        arr.sort(
          (a, b) =>
            (b.user_ratings_total || 0) - (a.user_ratings_total || 0)
        );
        break;
      case "rating":
        arr.sort((a, b) => (b.rating || 0) - (a.rating || 0));
        break;
      case "lowRated":
        arr.sort((a, b) => (a.rating || 0) - (b.rating || 0));
        break;
      case "favorites":
        arr.sort((a, b) => {
          const aFav = favorites.includes(a.id);
          const bFav = favorites.includes(b.id);
          if (aFav !== bFav) return aFav ? -1 : 1;
          return (b.rating || 0) - (a.rating || 0);
        });
        break;
      case "visited":
        arr.sort((a, b) => {
          const aVisited = visitedSet.has(a.id);
          const bVisited = visitedSet.has(b.id);
          if (aVisited !== bVisited) return aVisited ? -1 : 1;
          return (b.user_ratings_total || 0) - (a.user_ratings_total || 0);
        });
        break;
      case "name":
      default:
        sortByName();
        break;
    }

    return arr;
  }, [cityClubs, sortMode, favorites, visitedSet]);

  const filteredClubs = useMemo(() => {
    const q = citySearch.trim().toLowerCase();
    if (!q) return sortedClubs;
    return sortedClubs.filter((club) => {
      const name = club.name?.toLowerCase() || "";
      const address = club.address?.toLowerCase() || "";
      return name.includes(q) || address.includes(q);
    });
  }, [sortedClubs, citySearch]);

  const filteredClubsWithAds = useMemo(
    () => injectNativeAds(filteredClubs, `city-${paramCity || "all"}`),
    [filteredClubs, paramCity]
  );

  /* ------------------------------------------------------------------------ */
  /* UI HELPERS                                                              */
  /* ------------------------------------------------------------------------ */

  // ⚠️ ICI : on ouvre désormais le VRAI écran localClubDetail
  // pour avoir EXACTEMENT le même affichage partout.
  const openClubDetail = (club: LocalClub) => {
    router.push({
      pathname: "/localClubDetail",
      params: { localId: club.id },
    });
  };

  const closeDetail = () => {
    setSelectedClub(null);
    setActionsOpen(false);
    setReviewModalOpen(false);
    setNewReviewText("");
    setNewReviewRating(0);
  };

  const renderSortModeLabel = (mode: SortMode) => {
    const option = SORT_OPTIONS.find((opt) => opt.mode === mode);
    return option ? option.title : "Sort";
  };

  const getClubImageSource = (club: LocalClub) => {
    if (LOCAL_IMAGES[club.id]) {
      return LOCAL_IMAGES[club.id];
    }
    if (club.image) return { uri: club.image };
    return { uri: IMAGE_PLACEHOLDER };
  };

  const cityGridKeyExtractor = (
    item: LocalClub | NativeAdSlot,
    index: number
  ) => (isNativeAdSlot(item) ? item.id : item.id);

  const renderCityClubCard = ({
    item,
    index,
  }: {
    item: LocalClub | NativeAdSlot;
    index: number;
  }) => {
    if (isNativeAdSlot(item)) {
      return (
        <Animated.View
          style={styles.cityNativeAdWrapper}
          entering={FadeInUp.delay(Math.min(index, 10) * 40)
            .springify()
            .damping(18)
            .stiffness(170)}
          layout={Layout.springify().damping(20).stiffness(180)}
        >
          <NativeAdCard slotId={item.slotId} />
        </Animated.View>
      );
    }

    const isVisited = visitedSet.has(item.id);
    const isFav = favorites.includes(item.id);

    const delay = Math.min(index, 10) * 40;

    return (
      <Animated.View
        style={{ width: "48%" }}
        entering={FadeInUp.delay(delay)
          .springify()
          .damping(18)
          .stiffness(170)}
        layout={Layout.springify().damping(20).stiffness(180)}
      >
        <Pressable
          onPress={() => openClubDetail(item)}
          style={({ pressed }) => [
            styles.card,
            pressed && {
              transform: [{ scale: 0.97 }],
              opacity: 0.9,
            },
          ]}
        >
          <Image source={getClubImageSource(item)} style={styles.cardImage} />

          <View style={styles.cardBody}>
            <Text numberOfLines={2} style={styles.cardTitle}>
              {item.name}
            </Text>
            <Text numberOfLines={1} style={styles.cardAddress}>
              {item.address}
            </Text>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 6,
              }}
            >
              <StarRating rating={item.rating} size={12} />
              <Text style={styles.cardRatingText}>
                {item.rating ? item.rating.toFixed(1) : "No rating"}
                {item.user_ratings_total != null
                  ? ` (${item.user_ratings_total})`
                  : ""}
              </Text>

              {isVisited && (
                <Ionicons
                  name="eye"
                  size={14}
                  color={BLUE_VISITED}
                  style={{ marginLeft: 6 }}
                />
              )}
              {isFav && (
                <Ionicons
                  name="heart"
                  size={14}
                  color={COLORS.danger}
                  style={{ marginLeft: 4 }}
                />
              )}
            </View>

            <Pressable
              style={styles.cardTicketButton}
              onPress={() =>
                router.push({
                  pathname: "/tickets/[clubId]",
                  params: {
                    clubId: item.id,
                    clubName: item.name,
                    city: item.city || niceCityName,
                  },
                })
              }
            >
              <Ionicons
                name="flash-outline"
                size={14}
                color={COLORS.text}
                style={{ marginRight: 6 }}
              />
              <Text style={styles.cardTicketText}>Prévente express</Text>
            </Pressable>
          </View>
        </Pressable>
      </Animated.View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* MODAL: SELECT LIST                                                      */
  /* ------------------------------------------------------------------------ */

  const SelectListModal = () => {
    const club = selectedClub;
    if (!openListModal || !club) return null;

    const handleCreateList = async () => {
      const title = newListTitle.trim();
      if (!title) return;
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }

      try {
        setIsCreatingList(true);

        const id = await createList(userId, {
          title,
          description: "",
          collaborative: false,
          private: false,
        });

        setUserLists((prev) => [
          ...prev,
          {
            id,
            title,
            description: "",
            collaborative: false,
            private: false,
            clubs: [],
          },
        ]);

        setNewListTitle("");
      } catch (e) {
        console.log("Error creating list (city)", e);
        Alert.alert("Error", "Could not create list.");
      } finally {
        setIsCreatingList(false);
      }
    };

    return (
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <Text style={styles.modalTitle}>Add “{club.name}” to a list</Text>

          {userLists.length === 0 ? (
            <Text style={styles.modalInfo}>
              You don’t have any list yet. Create one below.
            </Text>
          ) : (
            userLists.map((list) => {
              const isVisitedList =
                (list as any).kind === "visited" ||
                (typeof list.title === "string" &&
                  list.title.toLowerCase() === "visited");

              return (
                <Pressable
                  key={list.id}
                  onPress={async () => {
                    if (!userId) return;

                    try {
                      const payload = {
                        id: club.id,
                        placeId: club.id,
                        name: club.name,
                        city: club.city || niceCityName,
                        image: getClubImageSource(club),
                        myRating: 0,
                        globalRating: club.rating || 0,
                      };

                      await addClubToList(userId, list.id, payload);

                      setUserLists((prev) =>
                        prev.map((l) => {
                          if (l.id !== list.id) return l;
                          const cleaned = (l.clubs || []).filter(
                            (c: any) =>
                              (c.placeId || c.id) !== club.id
                          );
                          return {
                            ...l,
                            clubs: [...cleaned, payload],
                          };
                        })
                      );

                      if (isVisitedList) {
                        setVisitedListId(list.id);
                        setVisitedIds((prev) =>
                          prev.includes(club.id)
                            ? prev
                            : [...prev, club.id]
                        );
                      }

                      toggleInDefaultList(club.id);
                      setOpenListModal(false);
                      Alert.alert(
                        "NightAdvisor",
                        `Added to “${list.title}” successfully.`
                      );
                    } catch (e) {
                      console.log("Error adding club (city)", e);
                      Alert.alert("Error", "Could not add to list.");
                    }
                  }}
                  style={styles.modalRow}
                >
                  <Text style={styles.modalRowText}>{list.title}</Text>
                </Pressable>
              );
            })
          )}

          <View style={styles.modalCreateBlock}>
            <Text style={styles.modalCreateTitle}>Create a new list</Text>
            <View style={styles.modalCreateInputWrapper}>
              <TextInput
                value={newListTitle}
                onChangeText={setNewListTitle}
                placeholder="List name"
                placeholderTextColor={COLORS.textMute}
                style={styles.modalCreateInput}
              />
              <Pressable
                onPress={handleCreateList}
                disabled={
                  isCreatingList || newListTitle.trim().length === 0
                }
              >
                <Text
                  style={[
                    styles.modalCreateButtonText,
                    {
                      color:
                        newListTitle.trim().length === 0 || isCreatingList
                          ? COLORS.textMute
                          : COLORS.accent,
                    },
                  ]}
                >
                  {isCreatingList ? "…" : "Create"}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => setOpenListModal(false)}
            style={{ marginTop: 14, paddingVertical: 10 }}
          >
            <Text style={{ color: COLORS.textMute, textAlign: "center" }}>
              Cancel
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* BOTTOM SHEET: MORE ACTIONS (rate + like + visited)                      */
  /* ------------------------------------------------------------------------ */

  const ClubActionsSheet = () => {
    const d = selectedClub;
    const [localRating, setLocalRating] = useState(0);

    useEffect(() => {
      if (!actionsOpen || !d) return;

      let found = 0;
      for (const l of userLists) {
        const club = (l.clubs || []).find(
          (c: any) => (c.placeId || c.id) === d.id
        );
        if (club && typeof club.myRating === "number") {
          found = club.myRating;
          break;
        }
      }

      // si l’utilisateur a déjà une note NightAdvisor, on peut aussi l’utiliser
      if (!found && ratingData.myRating && ratingData.myRating > 0) {
        found = ratingData.myRating;
      }

      setLocalRating(found);
    }, [actionsOpen, d, userLists, ratingData.myRating]);

    if (!actionsOpen || !d) return null;

    const isFav = favorites.includes(d.id);
    const isVisited = visitedSet.has(d.id);

    const handleToggleVisited = async () => {
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }
      try {
        if (isVisited) {
          await removeVisitedClub(d.id);
        } else {
          await upsertVisitedClub(d, localRating || 0);

          if (localRating > 0 && ratingData.rate) {
            void ratingData.rate(localRating);
          }
        }
      } catch (e) {
        console.log("toggle visited error (city)", e);
      }
    };

    const handleRate = async (value: number) => {
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }
      setLocalRating(value);
      try {
        await upsertVisitedClub(d, value);
        if (ratingData.rate) {
          void ratingData.rate(value);
        }
      } catch (e) {
        console.log("rate error (city)", e);
      }
    };

    const CardRow = ({
      label,
      onPress,
      children,
    }: {
      label: string;
      onPress?: () => void;
      children?: React.ReactNode;
    }) => (
      <Pressable onPress={onPress} style={styles.actionRow}>
        <Text style={styles.actionRowLabel}>{label}</Text>
        {children}
      </Pressable>
    );

    return (
      <View style={styles.sheetOverlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />

          <Text style={styles.sheetTitle}>{d.name}</Text>
          <Text style={styles.sheetSubtitle}>Actions</Text>

          <View style={styles.sheetQuickRow}>
            <Pressable
              onPress={handleToggleVisited}
              style={{ alignItems: "center" }}
            >
              <Ionicons
                name={isVisited ? "eye" : "eye-outline"}
                size={24}
                color={isVisited ? BLUE_VISITED : COLORS.textDim}
              />
              <Text
                style={[
                  styles.sheetQuickLabel,
                  isVisited && { color: BLUE_VISITED, fontWeight: "700" },
                ]}
              >
                Already been
              </Text>
            </Pressable>

            <Pressable
              onPress={() => toggleFavorite(d.id)}
              style={{ alignItems: "center" }}
            >
              <Ionicons
                name={isFav ? "heart" : "heart-outline"}
                size={24}
                color={isFav ? COLORS.danger : COLORS.textDim}
              />
              <Text style={styles.sheetQuickLabel}>Like</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (!userId) {
                  Alert.alert("NightAdvisor", "User not ready yet.");
                  return;
                }
                setActionsOpen(false);
                setTimeout(() => setOpenListModal(true), 120);
              }}
              style={{ alignItems: "center" }}
            >
              <Ionicons
                name="list-outline"
                size={24}
                color={COLORS.textDim}
              />
              <Text style={styles.sheetQuickLabel}>Add to lists</Text>
            </Pressable>
          </View>

          <CardRow label="Rate">
            <View style={{ flexDirection: "row" }}>
              {[1, 2, 3, 4, 5].map((v) => (
                <Pressable
                  key={v}
                  onPress={() => handleRate(v)}
                  style={{ paddingHorizontal: 2 }}
                >
                  <Ionicons
                    name={localRating >= v ? "star" : "star-outline"}
                    size={22}
                    color={localRating >= v ? "#FBBF24" : COLORS.textDim}
                  />
                </Pressable>
              ))}
            </View>
          </CardRow>

          {selectedClub?.website ? (
            <CardRow
              label="Open website"
              onPress={() => Linking.openURL(selectedClub.website!)}
            >
              <Ionicons
                name="open-outline"
                size={18}
                color={COLORS.textDim}
              />
            </CardRow>
          ) : null}

          <Pressable
            onPress={() => setActionsOpen(false)}
            style={styles.sheetDoneButton}
          >
            <Text style={styles.sheetDoneText}>Done</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* SORT SHEET                                                              */
  /* ------------------------------------------------------------------------ */

  const SortSheet = () => {
    const animatedOverlay = overlayAnimatedStyle;
    const animatedSheet = sheetAnimatedStyle;

    if (!sortSheetVisible) return null;

    return (
      <Animated.View style={[styles.sortOverlay, animatedOverlay]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={closeSortSheet}
        />
        <Animated.View style={[styles.sortSheet, animatedSheet]}>
          <View style={styles.sortHandle} />
          <Text style={styles.sortTitle}>Arrange clubs</Text>
          <Text style={styles.sortSubtitle}>
            Choisis le mood qui t'inspire le plus.
          </Text>

          {SORT_OPTIONS.map((option) => {
            const active = option.mode === sortMode;
            return (
              <Pressable
                key={option.mode}
                onPress={() => {
                  setSortMode(option.mode);
                  closeSortSheet();
                }}
                style={[
                  styles.sortCard,
                  active && styles.sortCardActive,
                ]}
              >
                <View style={styles.sortCardIcon}>
                  <Ionicons
                    name={option.icon}
                    size={20}
                    color={active ? COLORS.accent : COLORS.textDim}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[
                      styles.sortCardTitle,
                      active && { color: COLORS.accent },
                    ]}
                  >
                    {option.title}
                  </Text>
                  <Text style={styles.sortCardSubtitle}>
                    {option.subtitle}
                  </Text>
                </View>
                {active && (
                  <Ionicons
                    name="checkmark-circle"
                    size={20}
                    color={COLORS.accent}
                  />
                )}
              </Pressable>
            );
          })}

          <Pressable
            onPress={closeSortSheet}
            style={styles.sortCloseButton}
          >
            <Text style={styles.sortCloseText}>Close</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* DETAIL VIEW (club sélectionné) – NE SERT PLUS AVEC localClubDetail      */
  /* ------------------------------------------------------------------------ */

  const DetailView = () => {
    const d = selectedClub;
    if (!d) return null;

    const isFav = favorites.includes(d.id);
    const isVisited = visitedSet.has(d.id);

    const naAverage = ratingData.average;
    const naCount = ratingData.count;

    return (
      <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
        {/* Ancien écran détail interne (plus utilisé) */}
        {/* On pourrait le supprimer si tu veux, mais je le laisse au cas où */}
      </SafeAreaView>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* ROOT RENDER                                                             */
  /* ------------------------------------------------------------------------ */

  // selectedClub n'est plus jamais défini (on navigue vers /localClubDetail),
  // donc ce bloc ne sera plus utilisé, mais je le garde pour éviter de tout casser.
  if (selectedClub) {
    return <DetailView />;
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
      <View style={styles.cityHeader}>
        <Pressable onPress={() => router.back()} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text style={styles.cityHeaderTitle}>{niceCityName}</Text>
        <Animated.View
          style={[styles.filterButtonWrap, filterButtonAnimatedStyle]}
        >
          <Pressable
            onPressIn={handleFilterPressIn}
            onPressOut={handleFilterPressOut}
            onPress={() => {
              handleFilterPressOut();
              openSortSheet();
            }}
            style={({ pressed }) => [
              styles.filterButton,
              pressed && styles.filterButtonPressed,
            ]}
          >
            <Ionicons name="options-outline" size={16} color={COLORS.text} />
            <Text style={styles.filterButtonText}>Filters</Text>
          </Pressable>
        </Animated.View>
      </View>

      <View style={styles.citySearchSection}>
        <View style={styles.citySearchInput}>
          <Ionicons
            name="search"
            size={16}
            color={COLORS.textMute}
            style={{ marginHorizontal: 10 }}
          />
          <TextInput
            style={styles.citySearchField}
            placeholder="Search clubs in this city"
            placeholderTextColor={COLORS.textMute}
            value={citySearch}
            onChangeText={setCitySearch}
            returnKeyType="search"
          />
          {citySearch.length > 0 && (
            <Pressable
              onPress={() => setCitySearch("")}
              hitSlop={8}
              style={{ paddingHorizontal: 10 }}
            >
              <Ionicons name="close-circle" size={16} color={COLORS.textMute} />
            </Pressable>
          )}
        </View>
      </View>

      {isLoadingLists && (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={COLORS.textDim} />
          <Text style={styles.loadingText}>Loading…</Text>
        </View>
      )}

      <FlatList
        data={filteredClubsWithAds}
        keyExtractor={cityGridKeyExtractor}
        numColumns={2}
        renderItem={({ item, index }) =>
          renderCityClubCard({ item, index })
        }
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        updateCellsBatchingPeriod={50}
        windowSize={8}
        removeClippedSubviews
        columnWrapperStyle={{
          justifyContent: "space-between",
          paddingHorizontal: 16,
        }}
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 120 }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>No club found for this city.</Text>
          </View>
        }
        showsVerticalScrollIndicator={false}
      />

      <SortSheet />
    </SafeAreaView>
  );
}

/* ============================================================================
   STYLES
============================================================================ */

const styles = StyleSheet.create({
  root: { flex: 1 },

  /* HEADER CITY LIST */
  cityHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  cityHeaderTitle: {
    flex: 1,
    textAlign: "center",
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "900",
  },
  filterButtonWrap: {
    borderRadius: 999,
    overflow: "visible",
  },
  filterButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.05)",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowOffset: { width: 0, height: 8 },
    shadowRadius: 14,
    elevation: 5,
  },
  filterButtonPressed: {
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  filterButtonText: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "600",
    marginLeft: 4,
  },
  citySearchSection: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  citySearchInput: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  citySearchField: {
    flex: 1,
    color: COLORS.text,
    paddingVertical: 10,
    fontSize: 14,
  },

  /* LIST CARDS */
  card: {
    width: "100%",
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 14,
    marginBottom: 14,
    overflow: "hidden",
  },
  cityNativeAdWrapper: {
    width: "48%",
    marginBottom: 14,
  },
  cardImage: {
    width: "100%",
    height: 140,
    backgroundColor: COLORS.surface,
  },
  cardBody: {
    padding: 8,
  },
  cardTitle: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 13,
  },
  cardAddress: {
    color: COLORS.textMute,
    fontSize: 11,
  },
  cardRatingText: {
    color: COLORS.textDim,
    marginLeft: 6,
    fontSize: 11,
  },
  cardTicketButton: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.accent,
  },
  cardTicketText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },

  /* DETAIL VIEW (ancien) */
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  detailHeaderTitle: {
    flex: 1,
    textAlign: "center",
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "700",
  },
  detailImage: {
    width: "100%",
    height: 260,
    backgroundColor: COLORS.surface,
  },
  detailName: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "900",
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
  },
  detailRowText: {
    color: COLORS.textDim,
    marginLeft: 6,
    flexShrink: 1,
    flex: 1,
  },
  detailRatingText: {
    color: COLORS.text,
    marginLeft: 8,
    fontSize: 13,
  },
  naRatingText: {
    color: COLORS.accent,
    marginLeft: 8,
    fontSize: 12,
    fontWeight: "700",
  },

  directionsButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    marginLeft: 10,
  },
  directionsButtonText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "700",
  },

  /* QUICK PILLS (detail ancien) */
  quickRow: {
    flexDirection: "row",
    marginTop: 14,
    marginBottom: 8,
  },
  quickPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    marginRight: 8,
  },
  quickPillActive: {
    backgroundColor: COLORS.surfaceElev,
  },
  quickPillText: {
    color: COLORS.textDim,
    fontSize: 12,
    fontWeight: "500",
  },

  /* ADD REVIEW */
  addReviewButton: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
  },
  addReviewText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "600",
  },

  /* REVIEWS */
  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 8,
  },
  reviewsLoading: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  loadingText: {
    marginLeft: 8,
    color: COLORS.textDim,
  },
  noReviewText: {
    color: COLORS.textMute,
    fontSize: 13,
    marginTop: 2,
  },
  reviewCard: {
    marginTop: 10,
    paddingVertical: 10,
    borderBottomColor: COLORS.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reviewHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  reviewAuthor: {
    color: COLORS.text,
    fontWeight: "600",
    fontSize: 13,
  },
  reviewDate: {
    color: COLORS.textMute,
    fontSize: 11,
  },
  reviewText: {
    color: COLORS.textDim,
    fontSize: 13,
    marginTop: 6,
  },

  /* GLOBAL INFO / EMPTY / LOADING */
  loadingRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginTop: 8,
    alignItems: "center",
  },
  emptyBox: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  emptyText: {
    color: COLORS.textMute,
    fontSize: 13,
  },

  /* MORE ACTIONS SHEET */
  sheetOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: "flex-end",
    backgroundColor: "#0007",
  },
  sheet: {
    backgroundColor: COLORS.surfaceElev,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: COLORS.line,
    alignSelf: "center",
    marginBottom: 14,
  },
  sheetTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  sheetSubtitle: {
    color: COLORS.textMute,
    fontSize: 13,
    textAlign: "center",
    marginBottom: 18,
  },
  sheetQuickRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginBottom: 18,
  },
  sheetQuickLabel: {
    color: COLORS.textDim,
    fontSize: 12,
    marginTop: 4,
  },
  actionRow: {
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  actionRowLabel: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "600",
  },
  sheetDoneButton: {
    marginTop: 18,
    alignSelf: "center",
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
  },
  sheetDoneText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 14,
  },

  /* LIST / REVIEW MODAL OVERLAY */
  modalOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
    backgroundColor: "#0008",
    justifyContent: "flex-end",
  },

  /* LIST MODAL SHEET */
  modalSheet: {
    backgroundColor: COLORS.surfaceElev,
    padding: 20,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 14,
  },
  modalInfo: {
    color: COLORS.textMute,
    fontSize: 13,
    marginBottom: 10,
  },
  modalRow: {
    paddingVertical: 12,
    borderBottomColor: COLORS.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalRowText: {
    color: COLORS.textDim,
    fontSize: 14,
  },
  modalCreateBlock: {
    marginTop: 16,
    paddingTop: 10,
    borderTopColor: COLORS.line,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  modalCreateTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 6,
  },
  modalCreateInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  modalCreateInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 13,
  },
  modalCreateButtonText: {
    fontWeight: "700",
    fontSize: 13,
  },

  /* ADD REVIEW SHEET */
  reviewSheet: {
    backgroundColor: COLORS.surfaceElev,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 20,
  },
  reviewInputWrapper: {
    marginTop: 4,
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 100,
  },
  reviewInput: {
    color: COLORS.text,
    fontSize: 14,
    minHeight: 80,
  },
  reviewButtonsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 16,
  },
  reviewCancelButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    marginRight: 8,
  },
  reviewCancelText: {
    color: COLORS.textMute,
    fontSize: 14,
  },
  reviewPostButton: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: COLORS.accent,
  },
  reviewPostText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },

  /* SORT SHEET */
  sortOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    bottom: 0,
    backgroundColor: "#0008",
    justifyContent: "flex-end",
  },
  sortSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 28,
  },
  sortHandle: {
    alignSelf: "center",
    width: 48,
    height: 4,
    borderRadius: 999,
    backgroundColor: COLORS.line,
    marginBottom: 16,
  },
  sortTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  sortSubtitle: {
    color: COLORS.textMute,
    fontSize: 13,
    marginTop: 4,
    marginBottom: 16,
  },
  sortCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginBottom: 10,
    backgroundColor: COLORS.surfaceElev,
  },
  sortCardActive: {
    borderColor: COLORS.accent,
    backgroundColor: "#8A2BE220",
  },
  sortCardIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },
  sortCardTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "700",
  },
  sortCardSubtitle: {
    color: COLORS.textMute,
    fontSize: 12,
    marginTop: 2,
  },
  sortCloseButton: {
    alignSelf: "center",
    marginTop: 6,
    paddingHorizontal: 32,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: COLORS.line,
  },
  sortCloseText: {
    color: COLORS.text,
    fontWeight: "600",
  },
});
