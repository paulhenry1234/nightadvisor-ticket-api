// app/clubDetail.tsx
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

import { useLanguage } from "./context/LanguageProvider";

/* =============================================================================
   FIREBASE
============================================================================= */
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";

import type { ListPayload } from "../firebase/lists";
import {
    addClubToList,
    createList,
    getUserLists,
    removeClubFromList,
} from "../firebase/lists";

import {
    ClubReview,
    createClubReview,
    listenToClubReviews,
} from "../firebase/reviews";

/* =============================================================================
   CONFIG & TYPES
============================================================================= */

const GOOGLE_PLACES_API_KEY: string =
  (Constants.expoConfig?.extra?.GOOGLE_PLACES_KEY as string) ||
  ((Constants as any).manifest?.extra?.GOOGLE_PLACES_KEY as string);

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

const IMAGE_PLACEHOLDER =
  "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop";

type RemoteClub = {
  id: string;
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  rating?: number;
  user_ratings_total?: number;
  city?: string;
  website?: string;
};

const SUB_RATING_CATEGORIES: { key: string; labelKey: string }[] = [
  { key: "ambiance", labelKey: "club.review.subrating.ambiance" },
  { key: "price", labelKey: "club.review.subrating.price" },
  { key: "music", labelKey: "club.review.subrating.music" },
];

const createInitialSubRatings = () =>
  SUB_RATING_CATEGORIES.reduce((acc, category) => {
    acc[category.key] = 0;
    return acc;
  }, {} as Record<string, number>);

/* =============================================================================
   HELPERS
============================================================================= */

// Construit l’URL d’une photo Places NEW.
// Si pas de name → on renvoie directement le placeholder.
const buildPhotoUrlNew = (name?: string) => {
  if (!name || !GOOGLE_PLACES_API_KEY) return IMAGE_PLACEHOLDER;
  return `https://places.googleapis.com/v1/${name}/media?maxHeightPx=1200&key=${GOOGLE_PLACES_API_KEY}`;
};

const normalizePhoneNumber = (value: string) => value.replace(/[^0-9+]/g, "");

const formatPriceLevelLabel = (
  level: number | undefined,
  localize: (value: string) => string
) => {
  if (level == null) return null;
  if (level <= 0) return localize("Free");
  const clamped = Math.min(Math.max(Math.round(level), 1), 4);
  return "€".repeat(clamped);
};

const StarRating = ({
  rating,
  size = 14,
}: {
  rating?: number | null;
  size?: number;
}) => {
  if (!rating || rating <= 0) return null;
  const rounded = Math.round(rating * 2) / 2;
  const stars = [];
  for (let i = 1; i <= 5; i++) {
    let name: keyof typeof Ionicons.glyphMap = "star-outline";
    if (rounded >= i) name = "star";
    else if (rounded >= i - 0.5) name = "star-half";
    stars.push(
      <Ionicons
        key={i}
        name={name}
        size={size}
        color="#FBBF24"
        style={{ marginLeft: i === 1 ? 0 : 2 }}
      />
    );
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      {stars}
    </View>
  );
};

const openDirections = (lat: number, lng: number) => {
  Linking.openURL(
    `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
  );
};

const cleanClubPayload = (club: RemoteClub, myRating: number) => ({
  id: club.id,
  placeId: club.id,
  name: club.name ?? "Unknown club",
  city: club.city || club.address || "",
  image: IMAGE_PLACEHOLDER, // on garde le placeholder dans Firestore
  myRating: typeof myRating === "number" ? myRating : 0,
  globalRating: typeof club.rating === "number" ? club.rating : 0,
});

/* =============================================================================
   MAIN
============================================================================= */

export default function ClubDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { translateLiteral, t } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );

  const placeIdParam =
    (typeof params.placeId === "string" && params.placeId) ||
    (typeof params.place_id === "string" && params.place_id) ||
    "";

  const [club, setClub] = useState<RemoteClub | null>(null);
  const [details, setDetails] = useState<any | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  /* ------------------------------------------------------------------------ */
  /*                         USER / FAVORITES / LISTES                        */
  /* ------------------------------------------------------------------------ */

  const [userId, setUserId] = useState<string | null>(null);
  const [userDisplayName, setUserDisplayName] = useState<string | null>(null);

  const [favorites, setFavorites] = useState<string[]>([]);
  const [defaultList, setDefaultList] = useState<string[]>([]);
  const [userLists, setUserLists] = useState<ListPayload[]>([]);

  const [visitedListId, setVisitedListId] = useState<string | null>(null);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);

  const [openListModal, setOpenListModal] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);

  const dialNumber = useCallback((value: string) => {
    const sanitized = normalizePhoneNumber(value);
    if (!sanitized) return;
    Linking.openURL(`tel:${sanitized}`);
  }, []);

  // Animations
  const heartScale = useRef(new Animated.Value(1)).current;
  const visitedScale = useRef(new Animated.Value(1)).current;
  const visitedOpacity = useRef(new Animated.Value(1)).current;

  const animateHeart = useCallback(() => {
    Animated.sequence([
      Animated.timing(heartScale, {
        toValue: 1.3,
        duration: 120,
        useNativeDriver: true,
      }),
      Animated.spring(heartScale, {
        toValue: 1,
        friction: 4,
        useNativeDriver: true,
      }),
    ]).start();
  }, [heartScale]);

  const animateVisited = useCallback(
    (becomingVisited: boolean) => {
      Animated.parallel([
        Animated.sequence([
          Animated.timing(visitedScale, {
            toValue: becomingVisited ? 1.1 : 0.95,
            duration: 120,
            useNativeDriver: true,
          }),
          Animated.spring(visitedScale, {
            toValue: 1,
            friction: 5,
            useNativeDriver: true,
          }),
        ]),
        Animated.timing(visitedOpacity, {
          toValue: becomingVisited ? 1 : 0.7,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [visitedOpacity, visitedScale]
  );

  const findVisitedList = (lists: ListPayload[]) => {
    return (
      lists.find((l) => l.kind === "visited") ||
      lists.find(
        (l) =>
          typeof l.title === "string" &&
          l.title.toLowerCase() === "clubs"
      ) ||
      lists.find(
        (l) =>
          typeof l.title === "string" &&
          l.title.toLowerCase() === "visited"
      ) ||
      null
    );
  };

  const loadUserData = useCallback(async (uid: string) => {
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
          data.displayName || data.username || data.name || null
        );
      } else {
        setFavorites([]);
        setDefaultList([]);
        setUserDisplayName(null);
      }
    } catch (e) {
      console.log("clubDetail loadUserData error", e);
    }

    try {
      const lists = await getUserLists(uid);
      setUserLists(lists);

      const visited = findVisitedList(lists);
      if (visited) {
        setVisitedListId(visited.id);
        setVisitedIds(
          (visited.clubs || []).map((c: any) => c.placeId || c.id)
        );
      } else {
        setVisitedListId(null);
        setVisitedIds([]);
      }
    } catch (e) {
      console.log("clubDetail getUserLists error", e);
    }
  }, []);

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
        console.log("clubDetail persistUserData error", e);
      }
    },
    []
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      (async () => {
        let uid: string;
        if (fbUser) {
          uid = fbUser.uid;
        } else {
          let local = await AsyncStorage.getItem("na_device_id");
          if (!local) {
            local = `user_${Date.now().toString(36)}_${Math.random()
              .toString(36)
              .slice(2)}`;
            await AsyncStorage.setItem("na_device_id", local);
          }
          uid = local;
        }
        setUserId(uid);
        await loadUserData(uid);
      })().catch((e) => console.log("clubDetail auth init error", e));
    });

    return () => unsub();
  }, [loadUserData, persistUserData]);

  const toggleFavorite = useCallback(
    (clubId: string) => {
      if (!userId) {
        Alert.alert("NightAdvisor", "Sign in (or wait a second) to use likes.");
        return;
      }
      setFavorites((prev) => {
        const wasFav = prev.includes(clubId);
        let next = prev;
        if (wasFav) {
          next = prev.filter((id) => id !== clubId);
        } else {
          if (prev.length >= 3) {
            Alert.alert(
              "NightAdvisor",
              "You can only have up to 3 favorites."
            );
            return prev;
          }
          next = [...prev, clubId];
          if (club && club.id === clubId) {
            animateHeart();
          }
        }
        void persistUserData(userId, next, defaultList);
        return next;
      });
    },
    [userId, defaultList, persistUserData, club, animateHeart]
  );

  const toggleInDefaultList = useCallback(
    (clubId: string) => {
      if (!userId) {
        Alert.alert(
          "NightAdvisor",
          "Sign in (or wait a second) to manage your lists."
        );
        return;
      }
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

  const ensureVisitedListId = useCallback(async (): Promise<string> => {
    if (!userId) throw new Error("User not ready");

    if (visitedListId) return visitedListId;

    const lists = await getUserLists(userId);
    setUserLists(lists);

    const visited = findVisitedList(lists);
    if (visited) {
      setVisitedListId(visited.id);
      setVisitedIds(
        (visited.clubs || []).map((c: any) => c.placeId || c.id)
      );
      return visited.id;
    }

    // fallback ultime
    const id = await createList(userId, {
      title: "Clubs",
      description: "Clubs you've been to",
      collaborative: false,
      private: false,
    });

    const newList: ListPayload = {
      id,
      title: "Clubs",
      description: "Clubs you've been to",
      collaborative: false,
      private: false,
      clubs: [],
    };

    const finalLists = [...lists, newList];
    setUserLists(finalLists);
    setVisitedListId(id);
    setVisitedIds([]);
    return id;
  }, [userId, visitedListId]);

  const upsertVisitedClub = useCallback(
    async (clubObj: RemoteClub, myRating: number) => {
      if (!userId) return;
      const listId = await ensureVisitedListId();

      const payload = cleanClubPayload(clubObj, myRating);
      await addClubToList(userId, listId, payload);

      setVisitedIds((prev) =>
        prev.includes(clubObj.id) ? prev : [...prev, clubObj.id]
      );
      setUserLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          const cleaned = (l.clubs || []).filter(
            (c: any) => (c.placeId || c.id) !== clubObj.id
          );
          return { ...l, clubs: [...cleaned, payload] };
        })
      );
    },
    [userId, ensureVisitedListId]
  );

  const removeVisitedClub = useCallback(
    async (clubId: string) => {
      if (!userId) return;
      const listId = await ensureVisitedListId();

      await removeClubFromList(userId, listId, clubId);

      setVisitedIds((prev) => prev.filter((id) => id !== clubId));
      setUserLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          return {
            ...l,
            clubs: (l.clubs || []).filter(
              (c: any) => (c.placeId || c.id) !== clubId
            ),
          };
        })
      );
    },
    [userId, ensureVisitedListId]
  );

  /* ------------------------------------------------------------------------ */
  /*                               REVIEWS                                    */
  /* ------------------------------------------------------------------------ */

  const [reviews, setReviews] = useState<ClubReview[]>([]);
  const [isLoadingReviews, setIsLoadingReviews] = useState(true);

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [newReviewText, setNewReviewText] = useState("");
  const [newReviewRating, setNewReviewRating] = useState(0);
  const [subRatings, setSubRatings] = useState<Record<string, number>>(
    createInitialSubRatings
  );
  const [isPostingReview, setIsPostingReview] = useState(false);

  useEffect(() => {
    if (!club?.id) return;

    setIsLoadingReviews(true);

    const unsub = listenToClubReviews(
      club.id,
      (items) => {
        setReviews(items);
        setIsLoadingReviews(false);
      },
      (err) => {
        console.log("clubDetail reviews listen error", err);
        setIsLoadingReviews(false);
      }
    );

    return () => unsub();
  }, [club?.id]);

  const submitReview = async () => {
    if (!club?.id) return;
    if (!userId) {
      Alert.alert(
        "NightAdvisor",
        "Sign in (or wait a second) to write a review."
      );
      return;
    }
    const text = newReviewText.trim();
    if (!text) return;

    const sanitizedSubRatings = SUB_RATING_CATEGORIES.reduce(
      (acc, category) => {
        const value = subRatings[category.key];
        if (typeof value === "number" && value > 0) {
          acc[category.key] = value;
        }
        return acc;
      },
      {} as Record<string, number>
    );

    try {
      setIsPostingReview(true);

      await createClubReview({
        clubId: club.id,
        userId,
        rating: newReviewRating || 0,
        text,
        clubName: club.name,
        city: club.address,
        subRatings:
          Object.keys(sanitizedSubRatings).length > 0
            ? sanitizedSubRatings
            : undefined,
        visitDate: null,
      });

      setNewReviewText("");
      setNewReviewRating(0);
      setSubRatings(createInitialSubRatings());
      setReviewModalOpen(false);
    } catch (e) {
      console.log("clubDetail submitReview error", e);
      Alert.alert("Error", "Could not post your review.");
    } finally {
      setIsPostingReview(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /*                      LOAD PLACE DETAILS (Places NEW)                     */
  /* ------------------------------------------------------------------------ */

  const loadDetails = useCallback(async (pid: string) => {
    try {
      setIsLoadingDetails(true);

      const fields =
        "id,displayName,formattedAddress,formattedPhoneNumber,nationalPhoneNumber,websiteUri,rating,userRatingCount,priceLevel,regularOpeningHours,photos,location";

      const res = await fetch(
        `https://places.googleapis.com/v1/places/${pid}?fields=${fields}`,
        {
          headers: {
            "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
            "X-Goog-FieldMask": fields,
          },
        }
      );

      const json = await res.json();

      if (json.error) {
        console.log("Places API NEW error:", json.error);
        return;
      }

      const mappedDetails = {
        place_id: json.id,
        name: json.displayName?.text,
        formatted_address: json.formattedAddress,
        formatted_phone_number:
          json.formattedPhoneNumber ??
          json.nationalPhoneNumber ??
          undefined,
        website: json.websiteUri,
        rating: json.rating,
        user_ratings_total: json.userRatingCount,
        price_level:
          typeof json.priceLevel === "number"
            ? json.priceLevel
            : typeof json.price_level === "number"
            ? json.price_level
            : undefined,
        opening_hours: {
          open_now: json.regularOpeningHours?.openNow ?? null,
          weekday_text: json.regularOpeningHours?.weekdayDescriptions ?? [],
        },
        photos: json.photos || [],
        geometry: {
          location: {
            lat: json.location?.latitude,
            lng: json.location?.longitude,
          },
        },
      };

      setDetails(mappedDetails);

      const remoteClub: RemoteClub = {
        id: mappedDetails.place_id,
        name: mappedDetails.name || "Unknown club",
        address: mappedDetails.formatted_address,
        lat: mappedDetails.geometry.location.lat,
        lng: mappedDetails.geometry.location.lng,
        rating: mappedDetails.rating,
        user_ratings_total: mappedDetails.user_ratings_total,
        website: mappedDetails.website,
      };

      setClub(remoteClub);
    } catch (e) {
      console.log("clubDetail NEW places details error", e);
    } finally {
      setIsLoadingDetails(false);
    }
  }, []);

  useEffect(() => {
    if (placeIdParam) loadDetails(placeIdParam);
  }, [placeIdParam, loadDetails]);

  /* ------------------------------------------------------------------------ */
  /*                         MODAL : ADD TO LIST                              */
  /* ------------------------------------------------------------------------ */

  const SelectListModal = () => {
    const [newListTitle, setNewListTitle] = useState("");
    const [isCreatingList, setIsCreatingList] = useState(false);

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
        console.log("clubDetail createList error", e);
        Alert.alert("Error", "Could not create list.");
      } finally {
        setIsCreatingList(false);
      }
    };

    const getListOrder = (title?: string | null, kind?: string) => {
      if (kind === "todo") return 0;
      if (kind === "visited") return 1;
      const lower = (title || "").toLowerCase();
      if (lower === "to-do list" || lower === "to do list") return 0;
      if (lower === "clubs" || lower === "club") return 1;
      return 2;
    };

    const sorted = [...userLists].sort((a, b) => {
      const oa = getListOrder(a.title as string | null, a.kind);
      const ob = getListOrder(b.title as string | null, b.kind);
      if (oa !== ob) return oa - ob;
      const tA = (a.title || "").toLowerCase();
      const tB = (b.title || "").toLowerCase();
      return tA.localeCompare(tB);
    });

    return (
      <View style={styles.modalOverlay}>
        <View style={styles.modalSheet}>
          <Text style={styles.modalTitle}>
            Add “{club.name}” to a list
          </Text>

          {sorted.length === 0 ? (
            <Text style={styles.modalInfo}>
              You don’t have any list yet. Create one below.
            </Text>
          ) : (
            sorted.map((list) => {
              const isVisitedList =
                list.kind === "visited" ||
                (typeof list.title === "string" &&
                  list.title.toLowerCase() === "visited") ||
                (typeof list.title === "string" &&
                  list.title.toLowerCase() === "clubs");

              return (
                <Pressable
                  key={list.id}
                  onPress={async () => {
                    if (!userId) return;
                    try {
                      const payload = cleanClubPayload(club, 0);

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
                      console.log("clubDetail add to list error", e);
                      Alert.alert("Error", "Could not add to list.");
                    }
                  }}
                  style={styles.modalRow}
                >
                  <Text style={styles.modalRowText}>
                    {list.title}
                  </Text>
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
  /*                     BOTTOM SHEET "MORE ACTIONS"                          */
  /* ------------------------------------------------------------------------ */

  const ClubActionsSheet = () => {
    const [localRating, setLocalRating] = useState(0);

    useEffect(() => {
      if (!actionsOpen || !club) return;
      let found = 0;
      for (const l of userLists) {
        const c = (l.clubs || []).find(
          (x: any) => (x.placeId || x.id) === club.id
        );
        if (c && typeof c.myRating === "number") {
          found = c.myRating;
          break;
        }
      }
      setLocalRating(found);
    }, [actionsOpen, club, userLists]);

    if (!actionsOpen || !club) return null;

    const isFav = favorites.includes(club.id);
    const isVisited = visitedIds.includes(club.id);

    const handleToggleVisited = async () => {
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }
      try {
        const becomingVisited = !isVisited;
        if (isVisited) {
          await removeVisitedClub(club.id);
        } else {
          await upsertVisitedClub(club, localRating || 0);
        }
        animateVisited(becomingVisited);
      } catch (e) {
        console.log("clubDetail toggle visited error", e);
      }
    };

    const handleRate = async (value: number) => {
      if (!userId) {
        Alert.alert("NightAdvisor", "User not ready yet.");
        return;
      }
      setLocalRating(value);
      try {
        await upsertVisitedClub(club, value);
      } catch (e) {
        console.log("clubDetail rate error", e);
      }
    };

    const Row = ({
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
          <Text style={styles.sheetTitle}>{club.name}</Text>
          <Text style={styles.sheetSubtitle}>Actions</Text>

          <View style={styles.sheetQuickRow}>
            <Pressable
              onPress={handleToggleVisited}
              style={{ alignItems: "center" }}
            >
              <Animated.View
                style={{
                  alignItems: "center",
                  opacity: visitedOpacity,
                  transform: [{ scale: visitedScale }],
                }}
              >
                <Ionicons
                  name={isVisited ? "eye" : "eye-outline"}
                  size={24}
                  color={isVisited ? BLUE_VISITED : COLORS.textDim}
                />
                <Text
                  style={[
                    styles.sheetQuickLabel,
                    isVisited && {
                      color: BLUE_VISITED,
                      fontWeight: "700",
                    },
                  ]}
                >
                  Already been
                </Text>
              </Animated.View>
            </Pressable>

            <Pressable
              onPress={() => toggleFavorite(club.id)}
              style={{ alignItems: "center" }}
            >
              <Animated.View
                style={{
                  transform: [{ scale: heartScale }],
                  alignItems: "center",
                }}
              >
                <Ionicons
                  name={isFav ? "heart" : "heart-outline"}
                  size={24}
                  color={isFav ? COLORS.danger : COLORS.textDim}
                />
                <Text style={styles.sheetQuickLabel}>Like</Text>
              </Animated.View>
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
              <Text style={styles.sheetQuickLabel}>
                {localize("Add to lists")}
              </Text>
            </Pressable>
          </View>

          <Row label="Rate">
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
                    color={
                      localRating >= v ? "#FBBF24" : COLORS.textDim
                    }
                  />
                </Pressable>
              ))}
            </View>
          </Row>

          {club.website ? (
            <Row
              label="Open website"
              onPress={() => Linking.openURL(club.website!)}
            >
              <Ionicons
                name="open-outline"
                size={18}
                color={COLORS.textDim}
              />
            </Row>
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
  /*                              RENDERING                                   */
  /* ------------------------------------------------------------------------ */

  if (!placeIdParam) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
        <View style={{ padding: 16 }}>
          <Pressable onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={22} color={COLORS.text} />
          </Pressable>
          <Text
            style={{
              color: COLORS.text,
              fontSize: 16,
              fontWeight: "700",
              marginTop: 12,
            }}
          >
            Missing placeId
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const d = details;
  const firstPhotoName: string | undefined = d?.photos?.[0]?.name;
  const img = buildPhotoUrlNew(firstPhotoName); // gère déjà le fallback
  const lat = d?.geometry?.location.lat;
  const lng = d?.geometry?.location.lng;
  const phoneNumber = d?.formatted_phone_number;
  const websiteUrl = d?.website;
  const priceLabel = formatPriceLevelLabel(d?.price_level, localize);

  const myRating = useMemo(() => {
    if (!club) return 0;
    for (const list of userLists) {
      const entry = (list.clubs || []).find(
        (c: any) => (c.placeId || c.id) === club.id
      );
      if (entry && typeof entry.myRating === "number" && entry.myRating > 0) {
        return entry.myRating;
      }
    }
    return 0;
  }, [club?.id, userLists]);

  const isFav = club ? favorites.includes(club.id) : false;
  const isVisited = club ? visitedIds.includes(club.id) : false;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
      {/* HEADER */}
      <View style={styles.detailHeader}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text numberOfLines={1} style={styles.detailHeaderTitle}>
          {d?.name || "Club details"}
        </Text>
        <Pressable
          onPress={() => {
            if (!club) return;
            setActionsOpen(true);
          }}
          style={{ paddingHorizontal: 4 }}
        >
          <Ionicons
            name="ellipsis-horizontal"
            size={22}
            color={COLORS.text}
          />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        showsVerticalScrollIndicator={false}
      >
        {/* IMAGE */}
        <Image
          source={{ uri: img }}
          style={styles.detailImage}
          resizeMode="cover"
        />

        {/* INFOS */}
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          <Text style={styles.detailName}>{d?.name}</Text>

          {d?.formatted_address && (
            <View style={styles.detailRow}>
              <Ionicons
                name="location-outline"
                size={16}
                color={COLORS.textMute}
              />
              <Text style={styles.detailRowText}>
                {d.formatted_address}
              </Text>

              {typeof lat === "number" &&
                typeof lng === "number" && (
                  <Pressable
                    style={styles.directionsButton}
                    onPress={() => openDirections(lat, lng)}
                  >
                    <Ionicons
                      name="navigate-outline"
                      size={14}
                      color={COLORS.text}
                      style={{ marginRight: 4 }}
                    />
                    <Text style={styles.directionsButtonText}>
                      Route
                    </Text>
                  </Pressable>
                )}
            </View>
          )}

          {typeof d?.rating === "number" && (
            <View style={[styles.detailRow, { marginTop: 8 }]}>
              <StarRating rating={d.rating} size={15} />
              <Text style={styles.detailRatingText}>
                {d.rating.toFixed(1)}
                {d.user_ratings_total != null
                  ? ` (${d.user_ratings_total} reviews)`
                  : ""}
              </Text>
              {isVisited && (
                <Text
                  style={{
                    marginLeft: 8,
                    color: BLUE_VISITED,
                    fontSize: 11,
                    fontWeight: "700",
                  }}
                >
                  Already been
                </Text>
              )}
              {isFav && (
                <Ionicons
                  name="heart"
                  size={16}
                  color={COLORS.danger}
                  style={{ marginLeft: 4 }}
                />
              )}
            </View>
          )}

          {myRating > 0 && (
            <View style={[styles.detailRow, { marginTop: 4 }]}>
              <StarRating rating={myRating} size={12} />
              <Text style={styles.myRatingText}>
                {localize("My rating")} · {myRating.toFixed(1)}
              </Text>
            </View>
          )}

          {phoneNumber && (
            <Pressable
              style={[styles.detailRow, { marginTop: 8 }]}
              onPress={() => dialNumber(phoneNumber)}
            >
              <Ionicons
                name="call-outline"
                size={16}
                color={COLORS.textDim}
              />
              <Text style={styles.detailRowText}>
                {localize("Phone")}: {phoneNumber}
              </Text>
            </Pressable>
          )}

          {websiteUrl && (
            <Pressable
              style={[styles.detailRow, { marginTop: 6 }]}
              onPress={() => {
                Linking.openURL(websiteUrl).catch(() => {});
              }}
            >
              <Ionicons
                name="globe-outline"
                size={16}
                color={COLORS.textDim}
              />
              <Text style={styles.detailRowText}>
                {localize("Website")}: {websiteUrl}
              </Text>
            </Pressable>
          )}

          {priceLabel && (
            <View style={[styles.detailRow, { marginTop: 6 }]}>
              <Ionicons
                name="cash-outline"
                size={16}
                color={COLORS.textDim}
              />
              <Text style={styles.detailRowText}>
                {localize("Price level")}: {priceLabel}
              </Text>
            </View>
          )}

          {/* QUICK ACTION PILLS */}
          {club && (
            <View style={styles.quickRow}>
              <Pressable
                style={[
                  styles.quickPill,
                  isVisited && styles.quickPillActive,
                ]}
                onPress={async () => {
                  if (!userId) {
                    Alert.alert(
                      "NightAdvisor",
                      "Sign in (or give it a second) to use this feature."
                    );
                    return;
                  }
                  try {
                    const becomingVisited = !isVisited;
                    if (isVisited) {
                      await removeVisitedClub(club.id);
                    } else {
                      await upsertVisitedClub(club, 0);
                    }
                    animateVisited(becomingVisited);
                  } catch (e) {
                    console.log("clubDetail quick visited error", e);
                  }
                }}
              >
                <Animated.View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    opacity: visitedOpacity,
                    transform: [{ scale: visitedScale }],
                  }}
                >
                  <Ionicons
                    name={isVisited ? "eye" : "eye-outline"}
                    size={16}
                    color={isVisited ? BLUE_VISITED : COLORS.textDim}
                    style={{ marginRight: 6 }}
                  />
                  <Text
                    style={[
                      styles.quickPillText,
                      isVisited && {
                        color: BLUE_VISITED,
                        fontWeight: "700",
                      },
                    ]}
                  >
                    Already been
                  </Text>
                </Animated.View>
              </Pressable>

              <Pressable
                style={[
                  styles.quickPill,
                  isFav && styles.quickPillActive,
                ]}
                onPress={() => toggleFavorite(club.id)}
              >
                <Animated.View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    transform: [{ scale: heartScale }],
                  }}
                >
                  <Ionicons
                    name={isFav ? "heart" : "heart-outline"}
                    size={16}
                    color={isFav ? COLORS.danger : COLORS.textDim}
                    style={{ marginRight: 6 }}
                  />
                  <Text
                    style={[
                      styles.quickPillText,
                      isFav && {
                        color: COLORS.danger,
                        fontWeight: "700",
                      },
                    ]}
                  >
                    Like
                  </Text>
                </Animated.View>
              </Pressable>

              <Pressable
                style={styles.quickPill}
                onPress={() => {
                  if (!userId) {
                    Alert.alert(
                      "NightAdvisor",
                      "Sign in (or give it a second) to manage your lists."
                    );
                    return;
                  }
                  setOpenListModal(true);
                }}
              >
                <Ionicons
                  name="list-outline"
                  size={16}
                  color={COLORS.textDim}
                  style={{ marginRight: 6 }}
                />
                <Text style={styles.quickPillText}>
                  {localize("Add to list")}
                </Text>
              </Pressable>
            </View>
          )}

          {/* TICKETS CTA */}
          {club && (
            <View style={styles.ticketBlock}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ticketTitle}>Acheter une prévente</Text>
                <Text style={styles.ticketSubtitle}>
                  Commission pour NightAdvisor + accès garanti pour tes utilisateurs.
                </Text>
              </View>
              <Pressable
                style={styles.ticketButton}
                onPress={() =>
                  router.push({
                    pathname: "/tickets/[clubId]",
                    params: {
                      clubId: club.id,
                      clubName: d?.name || club.name,
                      city: d?.city || club.city || d?.vicinity || "",
                      previewImage: img,
                    },
                  })
                }
              >
                <Text style={styles.ticketButtonText}>Acheter</Text>
              </Pressable>
            </View>
          )}

          {/* OPENING HOURS */}
          {d?.opening_hours?.weekday_text?.length > 0 && (
            <View style={{ marginTop: 16 }}>
              <Text style={styles.sectionTitle}>
                {localize("Opening hours")}
              </Text>
              {d.opening_hours.weekday_text.map(
                (line: string, i: number) => (
                  <Text key={i} style={styles.detailWeekday}>
                    {line}
                  </Text>
                )
              )}
            </View>
          )}

          {/* ADD REVIEW BUTTON */}
          {club && (
            <Pressable
              style={styles.addReviewButton}
              onPress={() => setReviewModalOpen(true)}
            >
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={18}
                color={COLORS.text}
                style={{ marginRight: 8 }}
              />
              <Text style={styles.addReviewText}>{localize("Add a review")}</Text>
            </Pressable>
          )}

          {/* REVIEWS SECTION */}
          {club && (
            <View style={{ marginTop: 24 }}>
              <Text style={styles.sectionTitle}>{localize("Reviews")}</Text>

              {isLoadingReviews ? (
                <View style={styles.reviewsLoading}>
                  <ActivityIndicator color={COLORS.textDim} />
                  <Text style={styles.loadingText}>
                    {localize("Loading reviews…")}
                  </Text>
                </View>
              ) : reviews.length === 0 ? (
                <Text style={styles.noReviewText}>
                  {localize("No review yet. Be the first to share your experience.")}
                </Text>
              ) : (
                reviews.map((rev) => {
                  let dateLabel = "";
                  const created = rev.createdAt as any;
                  if (created) {
                    const dObj =
                      created instanceof Date
                        ? created
                        : created.toDate
                        ? created.toDate()
                        : null;
                    if (dObj) {
                      dateLabel = dObj.toLocaleDateString();
                    }
                  }

                  const author =
                    rev.userId === userId && userDisplayName
                      ? userDisplayName
                      : "NightAdvisor user";

                  return (
                    <View key={rev.id} style={styles.reviewCard}>
                      <View style={styles.reviewHeaderRow}>
                        <Text style={styles.reviewAuthor}>
                          {author}
                        </Text>
                        {dateLabel ? (
                          <Text style={styles.reviewDate}>
                            {dateLabel}
                          </Text>
                        ) : null}
                      </View>

                      {rev.rating != null && rev.rating > 0 && (
                        <View style={{ marginTop: 4 }}>
                          <StarRating rating={rev.rating} size={12} />
                        </View>
                      )}

                      {rev.subRatings &&
                      Object.keys(rev.subRatings).length > 0 ? (
                        <View style={styles.reviewSubRatings}>
                          {SUB_RATING_CATEGORIES.map((category) => {
                            const value = rev.subRatings?.[category.key];
                            if (typeof value !== "number" || value <= 0) {
                              return null;
                            }
                            return (
                              <View
                                key={category.key}
                                style={styles.reviewSubRatingRow}
                              >
                                <Text style={styles.reviewSubRatingLabel}>
                                  {t(category.labelKey)}
                                </Text>
                                <StarRating rating={value} size={12} />
                              </View>
                            );
                          })}
                        </View>
                      ) : null}

                      {rev.text ? (
                        <Text style={styles.reviewText}>{rev.text}</Text>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* MODALS */}
      <ClubActionsSheet />
      <SelectListModal />

      {/* ADD REVIEW MODAL */}
      {reviewModalOpen && club && (
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={{ flex: 1, justifyContent: "flex-end" }}
          >
            <View style={styles.reviewSheet}>
              <View style={styles.sheetHandle} />

              <Text style={styles.modalTitle}>
                Add a review for {club.name}
              </Text>

              <Text style={styles.modalInfo}>{localize("Your rating")}</Text>
              <View style={{ flexDirection: "row", marginBottom: 8 }}>
                {[1, 2, 3, 4, 5].map((v) => (
                  <Pressable
                    key={v}
                    onPress={() => setNewReviewRating(v)}
                    style={{ paddingHorizontal: 2 }}
                  >
                    <Ionicons
                      name={
                        newReviewRating >= v ? "star" : "star-outline"
                      }
                      size={24}
                      color={
                        newReviewRating >= v
                          ? "#FBBF24"
                          : COLORS.textDim
                      }
                    />
                  </Pressable>
                ))}
              </View>

              <Text style={styles.modalInfo}>
                {t("club.review.subratings.title")}
              </Text>
              <View style={styles.subRatingsContainer}>
                {SUB_RATING_CATEGORIES.map((category) => {
                  const value = subRatings[category.key] ?? 0;
                  return (
                    <View key={category.key} style={styles.subRatingRow}>
                      <Text style={styles.subRatingLabel}>
                        {t(category.labelKey)}
                      </Text>
                      <View style={styles.subRatingStars}>
                        {[1, 2, 3, 4, 5].map((v) => (
                          <Pressable
                            key={v}
                            onPress={() =>
                              setSubRatings((prev) => ({
                                ...prev,
                                [category.key]: v,
                              }))
                            }
                            style={{ paddingHorizontal: 2 }}
                          >
                            <Ionicons
                              name={value >= v ? "star" : "star-outline"}
                              size={18}
                              color={
                                value >= v ? "#FBBF24" : COLORS.textDim
                              }
                            />
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  );
                })}
              </View>

              <Text style={styles.modalInfo}>Your review</Text>
              <View style={styles.reviewInputWrapper}>
                <TextInput
                  value={newReviewText}
                  onChangeText={setNewReviewText}
                  placeholder="Tell others about your night…"
                  placeholderTextColor={COLORS.textMute}
                  style={styles.reviewInput}
                  multiline
                  textAlignVertical="top"
                />
              </View>

              <View style={styles.reviewButtonsRow}>
                <Pressable
                  onPress={() => {
                    if (isPostingReview) return;
                    setReviewModalOpen(false);
                  }}
                  style={styles.reviewCancelButton}
                >
                  <Text style={styles.reviewCancelText}>Cancel</Text>
                </Pressable>

                <Pressable
                  onPress={submitReview}
                  disabled={
                    isPostingReview || newReviewText.trim().length === 0
                  }
                  style={[
                    styles.reviewPostButton,
                    (isPostingReview ||
                      newReviewText.trim().length === 0) && {
                      opacity: 0.5,
                    },
                  ]}
                >
                  <Text style={styles.reviewPostText}>
                    {isPostingReview ? "Posting…" : "Post"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      )}

      {isLoadingDetails && !club && (
        <View style={styles.detailsLoadingOverlay}>
          <ActivityIndicator size="large" color={COLORS.text} />
          <Text style={styles.loadingText}>Loading…</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

/* =============================================================================
   STYLES
============================================================================= */

const styles = StyleSheet.create({
  root: { flex: 1 },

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
  myRatingText: {
    color: COLORS.text,
    marginLeft: 8,
    fontSize: 12,
    fontWeight: "600",
  },
  sectionTitle: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 16,
    marginBottom: 6,
  },
  detailWeekday: {
    color: COLORS.textDim,
    fontSize: 13,
    marginTop: 2,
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

  /* QUICK PILLS */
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
  ticketBlock: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceElev,
    padding: 16,
    borderRadius: 16,
    marginTop: 18,
  },
  ticketTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  ticketSubtitle: {
    color: COLORS.textDim,
    fontSize: 12,
    marginTop: 4,
  },
  ticketButton: {
    marginLeft: 12,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  ticketButtonText: {
    color: COLORS.text,
    fontWeight: "700",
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
  reviewsLoading: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  loadingText: {
    marginLeft: 8,
    color: COLORS.textDim,
    fontSize: 13,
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
  reviewSubRatings: {
    marginTop: 6,
  },
  reviewSubRatingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  reviewSubRatingLabel: {
    color: COLORS.textDim,
    fontSize: 12,
  },

  /* MODALS COMMON */
  modalOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
    backgroundColor: "#0008",
    justifyContent: "flex-end",
  },

  /* LIST MODAL */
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
    marginBottom: 8,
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
  subRatingsContainer: {
    marginBottom: 12,
  },
  subRatingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  subRatingLabel: {
    color: COLORS.textDim,
    fontSize: 13,
    fontWeight: "500",
  },
  subRatingStars: {
    flexDirection: "row",
    alignItems: "center",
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

  /* DETAILS LOADING OVERLAY */
  detailsLoadingOverlay: {
    position: "absolute",
    bottom: 40,
    left: 0,
    right: 0,
    alignItems: "center",
  },
});
