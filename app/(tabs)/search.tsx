// app/(tabs)/search.tsx
// NIGHTADVISOR — SEARCH (OPTIMIZED / JSON TAGS READY 2025)
// - Priorité aux clubs locaux (JSON) + fallback Google Places
// - Animations Reanimated premium (cards + boutons)
// - Visited + Favorites + Lists connectés à Firestore
// - Compatible nouveaux JSON avec tags + city (pour ForYou / filtres futurs)

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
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
  DeviceEventEmitter,
  FlatList,
  Image,
  Keyboard,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

/* ============================================================================
   HAPTICS
============================================================================ */
import * as Haptics from "expo-haptics";

/* ============================================================================
   REANIMATED (animations premium)
============================================================================ */
import Animated, {
  FadeInUp,
  Layout,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

/* ============================================================================
   FIREBASE (Auth + Firestore)
============================================================================ */
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "../../firebase/firebaseConfig";

/* ============================================================================
   LISTS HELPERS
============================================================================ */
import type { ListPayload } from "../../firebase/lists";
import {
  addClubToList,
  createList,
  getUserLists,
  removeClubFromList,
} from "../../firebase/lists";

/* ============================================================================
   GOOGLE PLACES (clé facultative)
============================================================================ */
const GOOGLE_PLACES_API_KEY: string | undefined =
  (Constants.expoConfig?.extra?.GOOGLE_PLACES_KEY as string | undefined) ||
  ((Constants as any).manifest?.extra?.GOOGLE_PLACES_KEY as string | undefined);

/* ============================================================================
   DATA LOCALE — JSON dans /data/clubs/*.json
   (compatible nouveaux JSON avec tags + city)
============================================================================ */
import amsterdam from "../../data/clubs/amsterdam.json";
import berlin from "../../data/clubs/berlin.json";
import buenosaires from "../../data/clubs/buenosaires.json";
import dubai from "../../data/clubs/dubai.json";
import ibiza from "../../data/clubs/ibiza.json";
import lisbon from "../../data/clubs/lisbon.json";
import london from "../../data/clubs/london.json";
import losangeles from "../../data/clubs/losangeles.json";
import madrid from "../../data/clubs/madrid.json";
import miami from "../../data/clubs/miami.json";
import milan from "../../data/clubs/milan.json";
import montreal from "../../data/clubs/montreal.json";
import nyc from "../../data/clubs/nyc.json";
import paris from "../../data/clubs/paris.json";
import rome from "../../data/clubs/rome.json";
import seoul from "../../data/clubs/seoul.json";
import singapore from "../../data/clubs/singapore.json";
import tokyo from "../../data/clubs/tokyo.json";

/* ============================================================================
   IMAGES LOCALES (slug → require())
============================================================================ */
import { LOCAL_IMAGES } from "../localImages";
import { useLanguage } from "../context/LanguageProvider";
import { NativeAdCard } from "../../components/ads/NativeAdCard";
import {
  NativeAdSlot,
  injectNativeAds,
  isNativeAdSlot,
} from "../utils/nativeAds";

/* ============================================================================
   TYPES
============================================================================ */
type TagsBucket = {
  music?: string[];
  clientele?: string[];
  vibe?: string[];
};

type LocalClubJson = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  user_ratings_total?: number;
  image?: string | null;
  city?: string; // optionnel (au cas où tu le rajoutes en dur)
  tags?: TagsBucket; // pour ForYou / filtres futurs (déjà présent dans tes nouveaux JSON)
};

/* ============================================================================
   UTILS pour les JSON / DATA
============================================================================ */

const ensureUniqueIds = (arr: LocalClubJson[]) => {
  const seen = new Set<string>();
  return arr.map((club, index) => {
    let id = club.id;
    if (seen.has(id)) id = `${id}_${index}`;
    seen.add(id);
    return { ...club, id };
  });
};

const fillTemplate = (
  template: string,
  replacements: Record<string, string | number>
) =>
  Object.entries(replacements).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );

/* ============================================================================
   AGGREGATION DE TOUS LES CLUBS LOCAUX
   → basé sur tous les JSON dans /data/clubs
============================================================================ */

const RAW_JSON: any[] = [
  paris,
  berlin,
  london,
  ibiza,
  amsterdam,
  nyc,
  buenosaires,
  singapore,
  seoul,
  tokyo,
  losangeles,
  miami,
  montreal,
  milan,
  lisbon,
  madrid,
  dubai,
  rome,
];

const allLocalClubs: LocalClubJson[] = RAW_JSON.flatMap((city) =>
  Array.isArray(city?.clubs) ? city.clubs : []
);

const clubsData: LocalClubJson[] = ensureUniqueIds(
  allLocalClubs.map((c) => ({
    id: c.id,
    name: c.name,
    address: c.address,
    lat: c.lat,
    lng: c.lng,
    rating: c.rating,
    user_ratings_total: c.user_ratings_total,
    image: c.image ?? null,
    city: (c as any).city || undefined,
    tags: (c as any).tags || undefined,
  }))
);

/* =============================================================================
   TYPES
============================================================================= */

export type PlaceSearchResult = {
  place_id: string;
  name: string;
  formatted_address?: string;
  rating?: number;
  user_ratings_total?: number;
  opening_hours?: {
    open_now?: boolean;
  };
  price_level?: number;
  /** local = JSON/TS, google = API */
  source: "google" | "local";
  city?: string;
};

type PlaceDetails = {
  place_id: string;
  name: string;
  formatted_address?: string;
  formatted_phone_number?: string;
  website?: string;
  rating?: number;
  user_ratings_total?: number;
  opening_hours?: {
    open_now?: boolean;
    weekday_text?: string[];
  };
  geometry?: {
    location: {
      lat: number;
      lng: number;
    };
  };
  source?: "google" | "local";
};

type FavoriteClubPreview = {
  id: string;
  name: string;
  city?: string;
  address?: string;
  source?: "google" | "local";
};

type Favoritable = {
  place_id: string;
  name: string;
  formatted_address?: string;
  city?: string;
  source?: "google" | "local";
};

type RootMode = "search" | "detail" | "browse";
type BrowseMode =
  | "mostPopular"
  | "topRated"
  | "lowRated"
  | "nearYou"
  | "trending";

/* =============================================================================
   CONSTANTES UI
============================================================================= */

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

const IMAGE_PLACEHOLDER =
  "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop";

/* =============================================================================
   HELPERS
============================================================================= */

const buildPhotoUrl = () => IMAGE_PLACEHOLDER;

const buildLocalImageSource = (place: PlaceSearchResult) => {
  if (place.source === "local") {
    const img = LOCAL_IMAGES[place.place_id];
    if (img) return img;
  }
  return { uri: IMAGE_PLACEHOLDER };
};

const inferCityFromAddress = (address?: string) => {
  if (!address) return "";
  const parts = address.split(",");
  if (parts.length === 0) return address.trim();
  return parts[parts.length - 1].trim();
};

const sanitizeFavoriteClubs = (value: any): FavoriteClubPreview[] => {
  if (!Array.isArray(value)) return [];
  const cleaned: FavoriteClubPreview[] = [];
  value.forEach((entry) => {
    if (!entry || typeof entry !== "object") return;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (!id) return;
    cleaned.push({
      id,
      name:
        typeof entry.name === "string" && entry.name.trim()
          ? entry.name
          : "Favorite club",
      city:
        typeof entry.city === "string" && entry.city.trim()
          ? entry.city
          : undefined,
      address:
        typeof entry.address === "string" && entry.address.trim()
          ? entry.address
          : undefined,
      source: entry.source === "local" ? "local" : "google",
    });
  });
  return cleaned;
};

const buildFavoritePreview = (place: Favoritable): FavoriteClubPreview => ({
  id: place.place_id,
  name:
    typeof place.name === "string" && place.name.trim().length > 0
      ? place.name
      : "Favorite club",
  city:
    place.city && place.city.trim().length > 0
      ? place.city
      : inferCityFromAddress(place.formatted_address),
  address:
    typeof place.formatted_address === "string"
      ? place.formatted_address
      : undefined,
  source: place.source === "local" ? "local" : "google",
});

/**
 * Filtre strict pour les résultats Google.
 * On garde startsWith pour ne PAS changer le comportement UX actuel.
 */
const strictFilterResults = (results: PlaceSearchResult[], q: string) => {
  const t = q.toLowerCase();
  return results.filter((r) => r.name.toLowerCase().startsWith(t));
};

const formatPriceLabel = (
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
  rating?: number;
  size?: number;
}) => {
  if (!rating || rating <= 0) return null;
  const stars = [];
  const rounded = Math.round(rating * 2) / 2;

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
  const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  Linking.openURL(url);
};

/* =============================================================================
   CARD AVANCÉE AVEC ANIMATIONS REANIMATED (style Letterboxd)
============================================================================= */

type ClubCardProps = {
  item: PlaceSearchResult;
  index: number;
  isVisited: boolean;
  isFav: boolean;
  onOpenDetail: (p: PlaceSearchResult) => void;
  onToggleVisited: () => void;
  onToggleFavorite: () => void;
  localize: (value: string) => string;
};

function ClubCard({
  item,
  index,
  isVisited,
  isFav,
  onOpenDetail,
  onToggleVisited,
  onToggleFavorite,
  localize,
}: ClubCardProps) {
  const imageSource = buildLocalImageSource(item);
  const priceLabel = formatPriceLabel(item.price_level, localize);
  const openStatus = item.opening_hours?.open_now;

  const initialDelay = Math.min(index, 12) * 45;
  const cardScale = useSharedValue(0.92);
  const cardOpacity = useSharedValue(0);

  useEffect(() => {
    cardScale.value = withDelay(
      initialDelay,
      withSpring(1, { damping: 14, stiffness: 160 })
    );
    cardOpacity.value = withDelay(
      initialDelay,
      withTiming(1, { duration: 260 })
    );
  }, [initialDelay, cardOpacity, cardScale]);

  const cardAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.value }],
    opacity: cardOpacity.value,
  }));

  const visitedPulse = useSharedValue(1);
  useEffect(() => {
    if (isVisited) {
      visitedPulse.value = withSequence(
        withSpring(1.08, { damping: 10, stiffness: 260 }),
        withSpring(1, { damping: 14, stiffness: 200 })
      );
    } else {
      visitedPulse.value = withSpring(1, {
        damping: 16,
        stiffness: 200,
      });
    }
  }, [isVisited, visitedPulse]);

  const visitedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: visitedPulse.value }],
  }));

  const likeScale = useSharedValue(1);
  useEffect(() => {
    if (isFav) {
      likeScale.value = withSequence(
        withSpring(1.15, { damping: 12, stiffness: 260 }),
        withSpring(1, { damping: 16, stiffness: 220 })
      );
    } else {
      likeScale.value = withSpring(1, {
        damping: 16,
        stiffness: 220,
      });
    }
  }, [isFav, likeScale]);

  const likeStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));

  return (
    <Animated.View
      style={[styles.card, cardAnimatedStyle]}
      entering={FadeInUp.delay(initialDelay)
        .springify()
        .damping(18)
        .stiffness(170)}
      layout={Layout.springify().damping(20).stiffness(180)}
    >
      <Pressable
        style={styles.cardTopTouchable}
        onPress={() => onOpenDetail(item)}
      >
        <Image source={imageSource} style={styles.cardImage} />

        <View style={styles.cardBody}>
          <Text numberOfLines={2} style={styles.cardTitle}>
            {item.name}
          </Text>
          {item.formatted_address && (
            <Text numberOfLines={1} style={styles.cardAddress}>
              {item.formatted_address}
            </Text>
          )}

          <View style={styles.cardRatingRow}>
            <StarRating rating={item.rating} size={12} />
            <Text style={styles.cardRatingText}>
              {item.rating
                ? item.rating.toFixed(1)
                : localize("No rating")}
              {item.user_ratings_total != null
                ? ` (${item.user_ratings_total})`
                : ""}
            </Text>
          </View>
          {(priceLabel || typeof openStatus === "boolean") && (
            <View style={styles.cardMetaRow}>
              {priceLabel && (
                <View style={styles.cardMetaChip}>
                  <Ionicons
                    name="cash"
                    size={12}
                    color={COLORS.textDim}
                    style={{ marginRight: 4 }}
                  />
                  <Text style={styles.cardMetaText}>
                    {localize("Price level")}: {priceLabel}
                  </Text>
                </View>
              )}
              {typeof openStatus === "boolean" && (
                <View style={styles.cardMetaChip}>
                  <Ionicons
                    name={openStatus ? "ellipse" : "ellipse-outline"}
                    size={10}
                    color={openStatus ? "#4ade80" : COLORS.textMute}
                    style={{ marginRight: 4 }}
                  />
                  <Text style={styles.cardMetaText}>
                    {localize(openStatus ? "Open now" : "Closed now")}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>

      <View style={styles.cardActionsRow}>
        <Animated.View style={[styles.actionButtonWrapper, visitedStyle]}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
                () => {}
              );
              onToggleVisited();
            }}
            style={({ pressed }) => [
              styles.actionButton,
              {
                backgroundColor: isVisited ? "#4ade80" : COLORS.surface,
                transform: [{ scale: pressed ? 0.96 : 1 }],
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <Ionicons
              name={isVisited ? "checkmark-circle" : "eye-outline"}
              size={15}
              color={isVisited ? "#000" : COLORS.text}
              style={{ marginRight: 6 }}
            />
            <Text
              style={{
                color: isVisited ? "#000" : COLORS.text,
                fontWeight: "700",
                fontSize: 12,
              }}
            >
              {isVisited
                ? localize("Already been")
                : localize("Mark as been")}
            </Text>
          </Pressable>
        </Animated.View>

        <Animated.View style={[styles.likeButtonWrapper, likeStyle]}>
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onToggleFavorite();
            }}
            style={({ pressed }) => [
              styles.likeButton,
              {
                transform: [{ scale: pressed ? 0.9 : 1 }],
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <Ionicons
              name={isFav ? "heart" : "heart-outline"}
              size={16}
              color={isFav ? "#ff6b81" : COLORS.textDim}
            />
          </Pressable>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

/* =============================================================================
   MAIN
============================================================================= */

export default function SearchScreen() {
  const router = useRouter();
  const { t, translateLiteral } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );
  const [mode, setMode] = useState<RootMode>("search");

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [recentClubs, setRecentClubs] = useState<PlaceSearchResult[]>([]);

  const [selectedDetails, setSelectedDetails] = useState<PlaceDetails | null>(
    null
  );
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);

  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(
    null
  );

  const [browseMode, setBrowseMode] = useState<BrowseMode | null>(null);
  const [browseResults, setBrowseResults] = useState<PlaceSearchResult[]>([]);
  const [isLoadingBrowse, setIsLoadingBrowse] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoriteMeta, setFavoriteMeta] = useState<FavoriteClubPreview[]>([]);
  const [defaultList, setDefaultList] = useState<string[]>([]);

  const [userLists, setUserLists] = useState<ListPayload[]>([]);
  const [openListModal, setOpenListModal] = useState(false);

  const [visitedListId, setVisitedListId] = useState<string | null>(null);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);

  const [customRating, setCustomRating] = useState<{
    average: number;
    count: number;
  } | null>(null);

  const [actionsOpen, setActionsOpen] = useState(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<TextInput | null>(null);

  // micro-optimisation : éviter de relancer la même recherche deux fois
  const lastSearchKeyRef = useRef<string>("");

  /* ------------------------------------------------------------------------ */
  /*                   PSEUDO-USER : AUTH UID + DEVICE ID                     */
  /* ------------------------------------------------------------------------ */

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
        setFavoriteMeta(sanitizeFavoriteClubs(data.favoriteClubs));
      } else {
        setFavorites([]);
        setDefaultList([]);
        setFavoriteMeta([]);
      }
    } catch (e) {
      console.log("Error loading user data", e);
    }

    try {
      const lists = await getUserLists(uid);
      setUserLists(lists);

      const visited = lists.find(
        (l: any) =>
          l.kind === "visited" ||
          (typeof l.title === "string" &&
            l.title.toLowerCase() === "visited")
      );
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
      console.log("Error loading user lists", e);
    }
  }, []);

  const persistUserData = useCallback(
    async (
      uid: string,
      favs: string[],
      list: string[],
      favClubs?: FavoriteClubPreview[]
    ) => {
      try {
        const ref = doc(db, "users", uid);
        const payload: Record<string, any> = {
          favorites: favs,
          defaultList: list,
        };
        if (favClubs !== undefined) {
          payload.favoriteClubs = favClubs;
        }
        await setDoc(ref, payload, { merge: true });
      } catch (e) {
        console.log("Error saving user data", e);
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
      })().catch((e) => console.log("auth/device init error", e));
    });

    return () => unsub();
  }, [loadUserData, persistUserData]);

  // 🔄 LISTENER GLOBAL — quand un autre écran émet "na_global_update"
  // on recharge les favoris / visited / listes pour garder tout cohérent
  useEffect(() => {
    if (!userId) return;
    const sub = DeviceEventEmitter.addListener("na_global_update", () => {
      loadUserData(userId);
    });
    return () => sub.remove();
  }, [userId, loadUserData]);

  const searchResultsWithAds = useMemo(
    () => injectNativeAds(results, "search-grid"),
    [results]
  );

  const browseResultsWithAds = useMemo(
    () => injectNativeAds(browseResults, `browse-${browseMode ?? "all"}`),
    [browseResults, browseMode]
  );

  const toggleFavorite = useCallback(
    (place?: Favoritable | null) => {
      if (!userId) {
        console.log("toggleFavorite called without userId yet");
        return;
      }
      if (!place || !place.place_id) {
        console.log("toggleFavorite missing place payload");
        return;
      }

      setFavorites((prev) => {
        let next = prev;
        let added = false;

        if (prev.includes(place.place_id)) {
          next = prev.filter((id) => id !== place.place_id);
        } else {
          added = true;
          if (prev.length >= 3) {
            next = [...prev.slice(1), place.place_id];
          } else {
            next = [...prev, place.place_id];
          }
        }

        const metaMap = new Map<string, FavoriteClubPreview>();
        favoriteMeta.forEach((entry) => {
          if (next.includes(entry.id)) {
            metaMap.set(entry.id, entry);
          }
        });
        if (added) {
          metaMap.set(place.place_id, buildFavoritePreview(place));
        }

        const orderedMeta = next
          .map((id) => metaMap.get(id))
          .filter((entry): entry is FavoriteClubPreview => Boolean(entry));

        setFavoriteMeta(orderedMeta);
        void persistUserData(userId, next, defaultList, orderedMeta);

        // 🔔 sync globale
        DeviceEventEmitter.emit("na_global_update");
        return next;
      });
    },
    [userId, defaultList, persistUserData, favoriteMeta]
  );

  const toggleInDefaultList = useCallback(
    (placeId: string) => {
      if (!userId) {
        console.log("toggleInDefaultList called without userId yet");
        return;
      }

      setDefaultList((prev) => {
        let next: string[];
        if (prev.includes(placeId)) {
          next = prev.filter((id) => id !== placeId);
        } else {
          next = [...prev, placeId];
        }
        void persistUserData(userId, favorites, next);
        // 🔔 sync globale
        DeviceEventEmitter.emit("na_global_update");
        return next;
      });
    },
    [userId, favorites, persistUserData]
  );

  const gridKeyExtractor = (
    item: PlaceSearchResult | NativeAdSlot,
    index: number
  ) =>
    isNativeAdSlot(item)
      ? item.id
      : `${item.source}_${item.place_id}_${index}`;

  const renderGridItem = ({
    item,
    index,
  }: {
    item: PlaceSearchResult | NativeAdSlot;
    index: number;
  }) => {
    if (isNativeAdSlot(item)) {
      return (
        <View style={styles.nativeAdGridItem}>
          <NativeAdCard slotId={item.slotId} />
        </View>
      );
    }

    return (
      <ClubCard
        item={item}
        index={index}
        isVisited={visitedIds.includes(item.place_id)}
        isFav={favorites.includes(item.place_id)}
        onOpenDetail={openClubDetail}
        onToggleFavorite={() => toggleFavorite(item)}
        onToggleVisited={() => {
          const currentlyVisited = visitedIds.includes(item.place_id);
          if (currentlyVisited) {
            void removeVisitedClub(item.place_id);
          } else {
            void upsertVisitedClub(mapSearchResultToDetails(item), 0);
          }

          toggleInDefaultList(item.place_id);
        }}
        localize={localize}
      />
    );
  };

  /* ------------------------------------------------------------------------ */
  /*            HELPERS POUR LA LISTE SPÉCIALE "VISITED"                      */
  /* ------------------------------------------------------------------------ */

  const ensureVisitedListId = useCallback(async (): Promise<string> => {
    if (!userId) {
      throw new Error("User not ready");
    }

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
    async (place: PlaceDetails, myRating: number) => {
      if (!userId) return;
      const listId = await ensureVisitedListId();

      const clubPayload = {
        id: place.place_id,
        placeId: place.place_id,
        name: place.name,
        city: place.formatted_address || "",
        image: buildPhotoUrl(),
        myRating,
        globalRating: place.rating || 0,
      };

      await addClubToList(userId, listId, clubPayload);

      setVisitedIds((prev) =>
        prev.includes(place.place_id) ? prev : [...prev, place.place_id]
      );
      setUserLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          const cleaned = (l.clubs || []).filter(
            (c: any) => (c.placeId || c.id) !== place.place_id
          );
          return {
            ...l,
            clubs: [...cleaned, clubPayload],
          };
        })
      );

      // 🔔 sync globale
      DeviceEventEmitter.emit("na_global_update");
    },
    [userId, ensureVisitedListId]
  );

  const removeVisitedClub = useCallback(
    async (placeId: string) => {
      if (!userId || !visitedListId) return;
      await removeClubFromList(userId, visitedListId, placeId);

      setVisitedIds((prev) => prev.filter((id) => id !== placeId));
      setUserLists((prev) =>
        prev.map((l) => {
          if (l.id !== visitedListId) return l;
          return {
            ...l,
            clubs: (l.clubs || []).filter(
              (c: any) => (c.placeId || c.id) !== placeId
            ),
          };
        })
      );

      // 🔔 sync globale
      DeviceEventEmitter.emit("na_global_update");
    },
    [userId, visitedListId]
  );

  const mapSearchResultToDetails = (place: PlaceSearchResult): PlaceDetails => ({
    place_id: place.place_id,
    name: place.name,
    formatted_address: place.formatted_address,
    rating: place.rating,
    user_ratings_total: place.user_ratings_total,
  });

  /* ------------------------------------------------------------------------ */
  /*                            LOCATION (Near you)                           */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    const askLocation = async () => {
      try {
        const { status } =
          await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          const pos = await Location.getCurrentPositionAsync({});
          setLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
        }
      } catch (e) {
        console.log("Location error:", e);
      }
    };

    askLocation();
  }, []);

  /* ------------------------------------------------------------------------ */
  /*                               SEARCH LOGIC                               */
  /* ------------------------------------------------------------------------ */

  const performSearch = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      const key = trimmed.toLowerCase();

      // micro-opt : éviter de refaire la même recherche
      if (key === lastSearchKeyRef.current) return;
      lastSearchKeyRef.current = key;

      if (trimmed === "") {
        setResults([]);
        setIsSearching(false);
        return;
      }

      setIsSearching(true);

      try {
        const term = trimmed.toLowerCase();

        // 1) On commence par les clubs locaux
        const localMatches = clubsData.filter((club) => {
          const name = club.name.toLowerCase();
          const addr = (club.address || "").toLowerCase();
          return name.includes(term) || addr.includes(term);
        });

        if (localMatches.length > 0) {
          const mappedLocal: PlaceSearchResult[] = localMatches.map(
            (item: any) => ({
              place_id: item.id,
              name: item.name,
              formatted_address: item.address,
              rating: item.rating,
              user_ratings_total: item.user_ratings_total,
              source: "local",
              city: item.city,
            })
          );

          setResults(mappedLocal);
          setIsSearching(false);
          return;
        }

        // 2) Sinon → Google Places (si clé dispo)
        if (!GOOGLE_PLACES_API_KEY) {
          setResults([]);
          setIsSearching(false);
          return;
        }

        const url =
          "https://maps.googleapis.com/maps/api/place/findplacefromtext/json" +
          `?input=${encodeURIComponent(trimmed + " nightclub")}` +
          "&inputtype=textquery" +
          "&fields=place_id,name,formatted_address,geometry,rating,user_ratings_total,opening_hours,price_level" +
          `&key=${GOOGLE_PLACES_API_KEY}`;

        const res = await fetch(url);
        const json = await res.json();

        if (json.status !== "OK" && json.status !== "ZERO_RESULTS") {
          console.log(
            "Google Places error:",
            json.status,
            json.error_message
          );
          setResults([]);
          setIsSearching(false);
          return;
        }

        const candidates = json.candidates || [];

        const mapped: PlaceSearchResult[] = candidates.map((item: any) => ({
          place_id: item.place_id,
          name: item.name,
          formatted_address: item.formatted_address,
          rating: item.rating,
          user_ratings_total: item.user_ratings_total,
          opening_hours: item.opening_hours,
          price_level:
            typeof item.price_level === "number"
              ? item.price_level
              : undefined,
          source: "google",
        }));

        const strict = strictFilterResults(mapped, trimmed);
        setResults(strict.length > 0 ? strict : mapped);
      } catch (err) {
        console.warn("Search error:", err);
        setResults([]);
      } finally {
        setIsSearching(false);
      }
    },
    []
  );

  const onChangeQuery = (text: string) => {
    setQuery(text);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      performSearch(text);
    }, 150);
  };

  /* ------------------------------------------------------------------------ */
  /*                       BROWSE MODES                                       */
  /* ------------------------------------------------------------------------ */

  const browseTitle = (m: BrowseMode | null) => {
    if (!m) return "";
    if (m === "mostPopular") return localize("Most popular");
    if (m === "topRated") return localize("Top rated");
    if (m === "lowRated") return localize("Less rated");
    if (m === "nearYou") return localize("Near you");
    return localize("Trending");
  };

  const openBrowseMode = (newMode: BrowseMode) => {
    Haptics.selectionAsync().catch(() => {});
    setBrowseMode(newMode);
    setMode("browse");
    setIsLoadingBrowse(true);

    setTimeout(() => {
      const arr: LocalClubJson[] = [...clubsData];

      if (newMode === "mostPopular") {
        arr.sort(
          (a, b) =>
            (b.user_ratings_total || 0) - (a.user_ratings_total || 0)
        );
      } else if (newMode === "topRated") {
        arr.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      } else if (newMode === "lowRated") {
        arr.sort((a, b) => (a.rating || 0) - (b.rating || 0));
      } else if (newMode === "nearYou" && location) {
        arr.sort((a, b) => {
          const da =
            Math.abs(a.lat - location.lat) +
            Math.abs(a.lng - location.lng);
          const db =
            Math.abs(b.lat - location.lat) +
            Math.abs(b.lng - location.lng);
          return da - db;
        });
      } else if (newMode === "trending") {
        arr.sort(() => Math.random() - 0.5);
      }

      const mapped: PlaceSearchResult[] = arr.map((item: any) => ({
        place_id: item.id,
        name: item.name,
        formatted_address: item.address,
        rating: item.rating,
        user_ratings_total: item.user_ratings_total,
        source: "local",
        city: item.city,
      }));

      setBrowseResults(mapped);
      setIsLoadingBrowse(false);
    }, 80);
  };

  const goBackFromBrowse = () => {
    setMode("search");
    setBrowseMode(null);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  /* ------------------------------------------------------------------------ */
  /*                      HISTORIQUE : DERNIERS CLUBS                         */
  /* ------------------------------------------------------------------------ */

  const addToRecentClubs = (place: PlaceSearchResult) => {
    setRecentClubs((prev) => {
      const existingIndex = prev.findIndex(
        (p) => p.place_id === place.place_id && p.source === place.source
      );
      const next = [...prev];
      if (existingIndex !== -1) {
        next.splice(existingIndex, 1);
      }
      next.unshift(place);
      return next;
    });
  };

  /* ------------------------------------------------------------------------ */
  /*                             CUSTOM RATING (DB)                           */
  /* ------------------------------------------------------------------------ */

  const loadCustomRating = useCallback(async (placeId: string) => {
    try {
      const ref = doc(db, "placeRatings", placeId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data() as any;
        const avg =
          typeof data.avg === "number"
            ? data.avg
            : typeof data.average === "number"
            ? data.average
            : null;
        const count =
          typeof data.count === "number"
            ? data.count
            : typeof data.total === "number"
            ? data.total
            : null;

        if (avg && avg > 0) {
          setCustomRating({
            average: avg,
            count: count ?? 0,
          });
        } else {
          setCustomRating(null);
        }
      } else {
        setCustomRating(null);
      }
    } catch (e) {
      console.log("Error loading custom rating", e);
      setCustomRating(null);
    }
  }, []);

  /* ------------------------------------------------------------------------ */
  /*                              CLUB DETAILS (OLD)                          */
  /* ------------------------------------------------------------------------ */

  const loadDetails = async (placeId: string) => {
    if (!GOOGLE_PLACES_API_KEY) return;

    try {
      setIsLoadingDetails(true);

      const fields =
        "place_id,name,formatted_address,formatted_phone_number,website,rating,user_ratings_total,opening_hours,geometry";
      const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${encodeURIComponent(
        fields
      )}&key=${GOOGLE_PLACES_API_KEY}`;

      const res = await fetch(url);
      const json = await res.json();

      if (json.status !== "OK") {
        console.log("Details status:", json.status, json.error_message);
        return;
      }

      const r = json.result;
      const mapped: PlaceDetails = {
        place_id: r.place_id,
        name: r.name,
        formatted_address: r.formatted_address,
        formatted_phone_number: r.formatted_phone_number,
        website: r.website,
        rating: r.rating,
        user_ratings_total: r.user_ratings_total,
        opening_hours: r.opening_hours,
        geometry: r.geometry,
        source: "google",
      };

      setSelectedDetails(mapped);
      if (mapped.place_id) {
        loadCustomRating(mapped.place_id);
      }
    } catch (e) {
      console.log("Details error", e);
    } finally {
      setIsLoadingDetails(false);
    }
  };

  /* ------------------------------------------------------------------------ */
  /*                           OPEN CLUB DETAIL                               */
  /* ------------------------------------------------------------------------ */

  const openClubDetail = (place: PlaceSearchResult) => {
    Keyboard.dismiss();
    addToRecentClubs(place);

    if (place.source === "local") {
      router.push({
        pathname: "/localClubDetail",
        params: { localId: place.place_id },
      });
      return;
    }

    router.push({
      pathname: "/clubDetail",
      params: { placeId: place.place_id },
    });
  };

  const goBackToSearch = () => {
    setMode("search");
    setSelectedDetails(null);
    setCustomRating(null);
    setActionsOpen(false);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  /* ------------------------------------------------------------------------ */
  /*                           OPEN CITY BROWSE                               */
  /* ------------------------------------------------------------------------ */

  const openCityBrowse = (city: string) => {
    Haptics.selectionAsync().catch(() => {});
    router.push({
      pathname: "/cityBrowse",
      params: { city },
    });
  };

  /* ------------------------------------------------------------------------ */
  /*                      MODALE "SELECT A LIST"                              */
  /* ------------------------------------------------------------------------ */

  const SelectListModal = () => {
    const [newListTitle, setNewListTitle] = useState("");
    const [isCreating, setIsCreating] = useState(false);

    if (!openListModal || !selectedDetails) return null;

    const club = selectedDetails;

    const handleCreateList = async () => {
      const title = newListTitle.trim();
      if (!title) return;
      if (!userId) {
        Alert.alert(localize("NightAdvisor"), localize("User not ready yet."));
        return;
      }
      try {
        setIsCreating(true);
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
        console.log("Error creating list", e);
        Alert.alert(localize("Error"), localize("Could not create list."));
      } finally {
        setIsCreating(false);
      }
    };

    return (
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          top: 0,
          backgroundColor: "#0008",
          justifyContent: "flex-end",
        }}
      >
        <View
          style={{
            backgroundColor: COLORS.surfaceElev,
            padding: 20,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
          }}
        >
          <Text
            style={{
              color: COLORS.text,
              fontSize: 16,
              fontWeight: "700",
              marginBottom: 14,
            }}
          >
            {fillTemplate(
              t("search.list.addPrompt", 'Add "{{name}}" to a list'),
              { name: club.name }
            )}
          </Text>

          {userLists.length === 0 ? (
            <Text
              style={{
                color: COLORS.textMute,
                fontSize: 13,
                marginBottom: 10,
              }}
            >
              {localize("You don’t have any list yet. Create one below.")}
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
                      const clubPayload = {
                        id: club.place_id,
                        placeId: club.place_id,
                        name: club.name,
                        city: club.formatted_address || "",
                        image: buildPhotoUrl(),
                        myRating: 0,
                        globalRating: club.rating || 0,
                      };

                      await addClubToList(userId, list.id, clubPayload);

                      setUserLists((prev) =>
                        prev.map((l) => {
                          if (l.id !== list.id) return l;
                          const cleaned = (l.clubs || []).filter(
                            (c: any) =>
                              (c.placeId || c.id) !== club.place_id
                          );
                          return {
                            ...l,
                            clubs: [...cleaned, clubPayload],
                          };
                        })
                      );

                      if (isVisitedList) {
                        setVisitedListId(list.id);
                        setVisitedIds((prev) =>
                          prev.includes(club.place_id)
                            ? prev
                            : [...prev, club.place_id]
                        );
                      }

                      toggleInDefaultList(club.place_id);

                      setOpenListModal(false);
                      Alert.alert(
                        localize("NightAdvisor"),
                        fillTemplate(
                          t(
                            "search.list.added",
                            "Added to “{{title}}” successfully."
                          ),
                          { title: list.title }
                        )
                      );
                    } catch (e) {
                      console.log("Error adding club to list", e);
                      Alert.alert(
                        localize("Error"),
                        localize("Could not add to list.")
                      );
                    }
                  }}
                  style={{
                    paddingVertical: 12,
                    borderBottomColor: COLORS.line,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  }}
                >
                  <Text style={{ color: COLORS.textDim, fontSize: 14 }}>
                    {list.title}
                  </Text>
                </Pressable>
              );
            })
          )}

          <View
            style={{
              marginTop: 16,
              paddingTop: 10,
              borderTopColor: COLORS.line,
              borderTopWidth: StyleSheet.hairlineWidth,
            }}
          >
            <Text
              style={{
                color: COLORS.text,
              fontSize: 14,
              fontWeight: "700",
              marginBottom: 6,
            }}
          >
            {localize("Create a new list")}
          </Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: COLORS.surface,
                borderRadius: 999,
                paddingHorizontal: 12,
                paddingVertical: 6,
              }}
            >
              <TextInput
                value={newListTitle}
                onChangeText={setNewListTitle}
                placeholder={localize("List name")}
                placeholderTextColor={COLORS.textMute}
                style={{
                  flex: 1,
                  color: COLORS.text,
                  fontSize: 13,
                }}
              />
              <Pressable
                onPress={handleCreateList}
                disabled={isCreating || newListTitle.trim().length === 0}
              >
                <Text
                  style={{
                    color:
                      newListTitle.trim().length === 0 || isCreating
                        ? COLORS.textMute
                        : COLORS.accent,
                    fontWeight: "700",
                    fontSize: 13,
                  }}
                >
                  {isCreating ? "…" : localize("Create")}
                </Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => setOpenListModal(false)}
            style={{ marginTop: 14, paddingVertical: 10 }}
          >
            <Text style={{ color: COLORS.textMute, textAlign: "center" }}>
              {localize("Cancel")}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /*                      BOTTOM SHEET "MORE ACTIONS"                         */
  /* ------------------------------------------------------------------------ */

  const ClubActionsSheet = () => {
    const d = selectedDetails;
    const [localRating, setLocalRating] = useState(0);

    useEffect(() => {
      if (!actionsOpen || !d) return;
      let found = 0;
      for (const l of userLists) {
        const club = (l.clubs || []).find(
          (c: any) => (c.placeId || c.id) === d.place_id
        );
        if (club && typeof club.myRating === "number") {
          found = club.myRating;
          break;
        }
      }
      setLocalRating(found);
    }, [actionsOpen, d, userLists]);

    if (!actionsOpen || !d) return null;

    const isFav = favorites.includes(d.place_id);
    const isVisited = visitedIds.includes(d.place_id);

    const handleToggleVisited = async () => {
      if (!userId) {
        Alert.alert(localize("NightAdvisor"), localize("User not ready yet."));
        return;
      }
      try {
        // 🔐 Si une note > 0 existe, on bloque la désactivation de "Already been"
        if (isVisited) {
          if (localRating > 0) {
            Alert.alert(
              localize("NightAdvisor"),
              localize(
                "Remove your rating before unmarking this club as visited."
              )
            );
            return;
          }
          await removeVisitedClub(d.place_id);
        } else {
          await upsertVisitedClub(d, localRating || 0);
        }

        toggleInDefaultList(d.place_id);

        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(
          () => {}
        );
      } catch (e) {
        console.log("toggle visited error", e);
      }
    };

    const handleRate = async (value: number) => {
      if (!userId) {
        Alert.alert(localize("NightAdvisor"), localize("User not ready yet."));
        return;
      }
      setLocalRating(value);
      try {
        await upsertVisitedClub(d, value);
        toggleInDefaultList(d.place_id);
        Haptics.selectionAsync().catch(() => {});
      } catch (e) {
        console.log("rate error", e);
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
      <Pressable
        onPress={onPress}
        style={{
          paddingVertical: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          style={{
            color: COLORS.text,
            fontSize: 14,
            fontWeight: "600",
          }}
        >
          {label}
        </Text>
        {children}
      </Pressable>
    );

    return (
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          justifyContent: "flex-end",
          backgroundColor: "#0007",
        }}
      >
        <View
          style={{
            backgroundColor: COLORS.surfaceElev,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            paddingHorizontal: 20,
            paddingTop: 16,
            paddingBottom: 24,
          }}
        >
          <View
            style={{
              width: 40,
              height: 4,
              borderRadius: 999,
              backgroundColor: COLORS.line,
              alignSelf: "center",
              marginBottom: 14,
            }}
          />

          <Text
            style={{
              color: COLORS.text,
              fontSize: 18,
              fontWeight: "800",
              textAlign: "center",
            }}
          >
            {d!.name}
          </Text>
          <Text
            style={{
              color: COLORS.textMute,
              fontSize: 13,
              textAlign: "center",
              marginBottom: 18,
            }}
          >
            {localize("Actions")}
          </Text>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-around",
              marginBottom: 18,
            }}
          >
            <Pressable
              onPress={handleToggleVisited}
              style={{ alignItems: "center" }}
            >
              <Ionicons
                name={isVisited ? "eye" : "eye-outline"}
                size={24}
                color={isVisited ? "#4ade80" : COLORS.textDim}
              />
              <Text
                style={{
                  color: COLORS.textDim,
                  fontSize: 12,
                  marginTop: 4,
                }}
              >
                {localize("Already been")}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                toggleFavorite(d!);
                Haptics.selectionAsync().catch(() => {});
              }}
              style={{ alignItems: "center" }}
            >
              <Ionicons
                name={isFav ? "heart" : "heart-outline"}
                size={24}
                color={isFav ? "#F97373" : COLORS.textDim}
              />
              <Text
                style={{
                  color: COLORS.textDim,
                  fontSize: 12,
                  marginTop: 4,
                }}
              >
                {localize("Like")}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (!userId) {
                  Alert.alert(
                    localize("NightAdvisor"),
                    localize("User not ready yet.")
                  );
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
              <Text
                style={{
                  color: COLORS.textDim,
                  fontSize: 12,
                  marginTop: 4,
                }}
              >
                {localize("Add to lists")}
              </Text>
            </Pressable>
          </View>

          <CardRow label={localize("Rate")}>
            <View style={{ flexDirection: "row" }}>
              {[1, 2, 3, 4, 5].map((v) => (
                <Pressable
                  key={v}
                  onPress={() => handleRate(v)}
                  style={{ paddingHorizontal: 2 }}
                >
                  <Ionicons
                    name={localRating >= v ? "star" : "star-outline"}
                    size={28}
                    color={
                      localRating >= v ? "#FBBF24" : COLORS.textDim
                    }
                  />
                </Pressable>
              ))}
            </View>
          </CardRow>

          {d!.website ? (
            <CardRow
              label={localize("Open website")}
              onPress={() => Linking.openURL(d!.website!)}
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
            style={{
              marginTop: 18,
              alignSelf: "center",
              paddingHorizontal: 24,
              paddingVertical: 10,
              borderRadius: 999,
              backgroundColor: COLORS.surface,
            }}
          >
            <Text
              style={{
                color: COLORS.text,
                fontWeight: "700",
                fontSize: 14,
              }}
            >
              {localize("Done")}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /*                                  UI                                      */
  /* ------------------------------------------------------------------------ */

  const BrowseSection = () => (
    <View style={styles.browseSection}>
      <Text style={styles.browseTitle}>{localize("Browse by")}</Text>

      <Pressable
        style={({ pressed }) => [
          styles.browseRow,
          pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
        ]}
        onPress={() => openBrowseMode("mostPopular")}
      >
        <Text style={styles.browseText}>{localize("Most popular")}</Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={COLORS.textDim}
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.browseRow,
          pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
        ]}
        onPress={() => openBrowseMode("topRated")}
      >
        <Text style={styles.browseText}>{localize("Top rated")}</Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={COLORS.textDim}
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.browseRow,
          pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
        ]}
        onPress={() => openBrowseMode("lowRated")}
      >
        <Text style={styles.browseText}>{localize("Less rated")}</Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={COLORS.textDim}
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.browseRow,
          pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
        ]}
        onPress={() => openBrowseMode("nearYou")}
      >
        <Text style={styles.browseText}>{localize("Near you")}</Text>
        <Ionicons
          name="location-outline"
          size={18}
          color={COLORS.textDim}
        />
      </Pressable>

      <Pressable
        style={({ pressed }) => [
          styles.browseRow,
          pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
        ]}
        onPress={() => openBrowseMode("trending")}
      >
        <Text style={styles.browseText}>{localize("Trending")}</Text>
        <Ionicons
          name="chevron-forward"
          size={18}
          color={COLORS.textDim}
        />
      </Pressable>
    </View>
  );

  const CityBrowseSection = () => (
    <View style={styles.browseSection}>
      <Text style={styles.browseTitle}>{localize("Browse cities")}</Text>

      {[
        ["all", "All clubs"],
        ["paris", "Paris"],
        ["berlin", "Berlin"],
        ["london", "London"],
        ["ibiza", "Ibiza"],
        ["amsterdam", "Amsterdam"],
        ["nyc", "New York"],
        ["buenosaires", "Buenos Aires"],
        ["singapore", "Singapore"],
        ["seoul", "Seoul"],
        ["tokyo", "Tokyo"],
        ["losangeles", "Los Angeles"],
        ["miami", "Miami"],
        ["montreal", "Montreal"],
        ["milan", "Milan"],
        ["lisbon", "Lisbon"],
        ["madrid", "Madrid"],
        ["dubai", "Dubai"],
        ["rome", "Rome"],
      ].map(([slug, label]) => (
        <Pressable
          key={slug}
          style={({ pressed }) => [
            styles.browseRow,
            pressed && { opacity: 0.7, transform: [{ scale: 0.98 }] },
          ]}
          onPress={() => openCityBrowse(slug)}
        >
          <Text style={styles.browseText}>
            {slug === "all" ? localize("All clubs") : label}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={18}
            color={COLORS.textDim}
          />
        </Pressable>
      ))}
    </View>
  );

  const DiscoverAdSection = ({
    slotId,
  }: {
    slotId: string;
  }) => (
    <View style={styles.nativeAdFullWidth}>
      <NativeAdCard slotId={slotId} />
    </View>
  );

  const RecentClubsSection = () => {
    if (recentClubs.length === 0) return null;

    return (
      <View style={styles.recentSection}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text style={styles.recentTitle}>
            {localize("Recent clubs")}
          </Text>

          <Pressable
            style={styles.clearHistoryButton}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setRecentClubs([]);
            }}
            hitSlop={8}
          >
            <Text style={styles.clearHistoryText}>
              {localize("Clear history")}
            </Text>
          </Pressable>
        </View>

        <FlatList
          data={recentClubs}
          keyExtractor={(item, index) =>
            `${item.source}_${item.place_id}_${index}`
          }
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 4, paddingTop: 4 }}
          renderItem={({ item }) => {
            const imgSource = buildLocalImageSource(item);
            return (
              <Pressable
                style={({ pressed }) => [
                  styles.recentCard,
                  pressed && {
                    transform: [{ scale: 0.97 }],
                    opacity: 0.9,
                  },
                ]}
                onPress={() => openClubDetail(item)}
              >
                <Image source={imgSource} style={styles.recentCardImage} />
                <Text numberOfLines={1} style={styles.recentCardTitle}>
                  {item.name}
                </Text>
              </Pressable>
            );
          }}
        />
      </View>
    );
  };

  /* ------------------------------------------------------------------------ */
  /*                 DETAILSCREEN (backup interne)                             */
  /* ------------------------------------------------------------------------ */

  const DetailScreen = () => {
    const d = selectedDetails;
    const img = { uri: IMAGE_PLACEHOLDER };

    const effectiveRating =
      (customRating && customRating.average) || (d?.rating ?? undefined);
    const effectiveCount =
      (customRating && customRating.count) ??
      (d?.user_ratings_total ?? undefined);
    const reviewsLabel =
      effectiveCount != null
        ? fillTemplate(
            t("search.detail.reviews", "{{count}} reviews"),
            { count: effectiveCount }
          )
        : null;

    const lat = d?.geometry?.location?.lat;
    const lng = d?.geometry?.location?.lng;

    return (
      <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
        <View style={styles.detailHeader}>
          <Pressable onPress={goBackToSearch}>
            <Ionicons name="chevron-back" size={22} color={COLORS.text} />
          </Pressable>
          <Text numberOfLines={1} style={styles.detailHeaderTitle}>
            {d?.name || localize("Club details")}
          </Text>
          <View style={{ width: 32 }} />
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 140 }}>
          <Image source={img} style={styles.detailImage} />
          <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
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
                {lat != null && lng != null && (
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
                      {localize("Route")}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {effectiveRating && (
              <View style={[styles.detailRow, { marginTop: 6 }]}>
                <StarRating rating={effectiveRating} size={14} />
                <Text style={styles.detailRatingText}>
                  {effectiveRating.toFixed(1)}
                  {reviewsLabel ? ` (${reviewsLabel})` : ""}
                </Text>
                {customRating && (
                  <Text style={styles.customRatingBadge}>
                    {localize("NightAdvisor rating")}
                  </Text>
                )}
              </View>
            )}

            {d?.opening_hours?.open_now != null && (
              <View style={[styles.detailRow, { marginTop: 8 }]}>
                <Ionicons
                  name={
                    d.opening_hours.open_now
                      ? "ellipse"
                      : "ellipse-outline"
                  }
                  size={10}
                  color={
                    d.opening_hours.open_now
                      ? "#4ade80"
                      : COLORS.textMute
                  }
                  style={{ marginRight: 4 }}
                />
                <Text
                  style={[
                    styles.detailRowText,
                    {
                      color: d.opening_hours.open_now
                        ? "#4ade80"
                        : COLORS.textMute,
                    },
                  ]}
                >
                  {d.opening_hours.open_now
                    ? localize("Open now")
                    : localize("Closed now")}
                </Text>
              </View>
            )}
          </View>
        </ScrollView>

        <ClubActionsSheet />
        <SelectListModal />

        {isLoadingDetails && (
          <View style={styles.detailsLoadingOverlay}>
            <ActivityIndicator size="large" color={COLORS.text} />
            <Text style={styles.loadingText}>{localize("Loading…")}</Text>
          </View>
        )}
      </SafeAreaView>
    );
  };

  /* ------------------------------------------------------------------------ */
  /*                             BROWSE SCREEN                                */
  /* ------------------------------------------------------------------------ */

  const BrowseScreen = () => {
    const title = browseTitle(browseMode);

    return (
      <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
        <View style={styles.browseHeader}>
          <Pressable
            onPress={goBackFromBrowse}
            style={{ paddingRight: 8 }}
          >
            <Ionicons name="chevron-back" size={22} color={COLORS.text} />
          </Pressable>
          <Text numberOfLines={1} style={styles.browseHeaderTitle}>
            {title}
          </Text>
          <View style={{ width: 32 }} />
        </View>

        {isLoadingBrowse && browseResults.length === 0 ? (
          <View style={styles.browseLoadingBox}>
            <ActivityIndicator size="large" color={COLORS.textDim} />
            <Text style={styles.loadingText}>
              {localize("Loading clubs…")}
            </Text>
          </View>
        ) : null}

        <FlatList
          data={browseResultsWithAds}
          keyExtractor={gridKeyExtractor}
          numColumns={2}
          renderItem={renderGridItem}
          columnWrapperStyle={{
            justifyContent: "space-between",
            paddingHorizontal: 16,
          }}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              !isLoadingBrowse ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>
                    {localize("No clubs to show.")}
                  </Text>
                </View>
              ) : null
            }
        />
      </SafeAreaView>
    );
  };

  /* ------------------------------------------------------------------------ */
  /*                               RENDER ROOT                                */
  /* ------------------------------------------------------------------------ */

  if (mode === "browse") {
    return <BrowseScreen />;
  }

  if (mode === "detail" && selectedDetails) {
    return <DetailScreen />;
  }

  const hasQuery = query.trim().length > 0;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
      <Text style={styles.headerTitle}>{localize("SEARCH")}</Text>

      <View style={styles.searchBar}>
        <Ionicons
          name="search-outline"
          size={18}
          color={COLORS.textMute}
          style={{ marginRight: 8 }}
        />

        <TextInput
          ref={inputRef}
          placeholder={localize("Search any nightclub worldwide")}
          placeholderTextColor={COLORS.textMute}
          value={query}
          onChangeText={onChangeQuery}
          style={styles.searchInput}
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          returnKeyType="search"
        />

        {query.length > 0 && (
          <Pressable
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setQuery("");
              setResults([]);
              lastSearchKeyRef.current = "";
              setTimeout(() => inputRef.current?.focus(), 10);
            }}
          >
            <Ionicons name="close-circle" size={18} color={COLORS.textDim} />
          </Pressable>
        )}
      </View>

      {hasQuery ? (
        <View style={{ flex: 1 }}>
          {isSearching && (
            <View style={styles.loadingRow}>
              <ActivityIndicator color={COLORS.textDim} />
              <Text style={styles.loadingText}>
                {localize("Searching…")}
              </Text>
            </View>
          )}

          <FlatList
            data={searchResultsWithAds}
            keyExtractor={gridKeyExtractor}
            numColumns={2}
            renderItem={renderGridItem}
            columnWrapperStyle={{
              justifyContent: "space-between",
              paddingHorizontal: 16,
            }}
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 120 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              !isSearching ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>
                    {localize("No club found for this search.")}
                  </Text>
                </View>
              ) : null
            }
          />
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 120 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.discoverBox}>
            <Ionicons
              name="sparkles-outline"
              size={26}
              color={COLORS.textDim}
              style={{ marginBottom: 8 }}
            />
            <Text style={styles.discoverTitle}>
              {localize("Discover nightclubs")}
            </Text>
            <Text style={styles.discoverText}>
              {localize(
                "Start typing the name of any club, city or area and we’ll search worldwide."
              )}
            </Text>

            <BrowseSection />
            <DiscoverAdSection slotId="search-discover-primary" />
            <CityBrowseSection />
            <DiscoverAdSection slotId="search-discover-cities" />
            <RecentClubsSection />
            <DiscoverAdSection slotId="search-discover-history" />
          </View>
        </ScrollView>
      )}

      <ClubActionsSheet />
      <SelectListModal />
    </SafeAreaView>
  );
}

/* =============================================================================
   STYLES
============================================================================= */

const styles = StyleSheet.create({
  root: { flex: 1 },

  headerTitle: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: "900",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
  },

  searchBar: {
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 999,
    backgroundColor: COLORS.surface,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 15,
  },

  discoverBox: {
    alignItems: "center",
    paddingVertical: 30,
    paddingHorizontal: 30,
  },
  discoverTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 4,
  },
  discoverText: {
    color: COLORS.textMute,
    fontSize: 13,
    textAlign: "center",
    marginBottom: 30,
  },

  browseSection: {
    width: "100%",
    marginTop: 30,
  },
  browseTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 14,
  },
  browseRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
  },
  browseText: {
    color: COLORS.textDim,
    fontSize: 15,
  },

  recentSection: {
    width: "100%",
    marginTop: 26,
  },
  recentTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },
  clearHistoryButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  clearHistoryText: {
    color: COLORS.textMute,
    fontSize: 12,
    textDecorationLine: "underline",
  },
  recentCard: {
    width: 120,
    marginRight: 10,
  },
  recentCardImage: {
    width: "100%",
    height: 110,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
  },
  recentCardTitle: {
    marginTop: 4,
    color: COLORS.text,
    fontSize: 12,
    fontWeight: "600",
  },

  loadingRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    marginTop: 8,
    alignItems: "center",
  },
  loadingText: { marginLeft: 8, color: COLORS.textDim },

  emptyBox: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  emptyText: {
    color: COLORS.textMute,
    fontSize: 13,
  },

  card: {
    width: "48%",
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 12,
    marginBottom: 14,
    overflow: "hidden",
  },
  nativeAdGridItem: {
    width: "48%",
    marginBottom: 14,
  },
  nativeAdFullWidth: {
    width: "100%",
    marginTop: 24,
  },
  cardTopTouchable: {
    width: "100%",
  },
  cardImage: { width: "100%", height: 140, backgroundColor: COLORS.surface },
  cardBody: { padding: 8 },
  cardTitle: { color: COLORS.text, fontWeight: "700", fontSize: 13 },
  cardAddress: { color: COLORS.textMute, fontSize: 11, marginTop: 2 },
  cardRatingRow: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  cardRatingText: { color: COLORS.textDim, marginLeft: 6, fontSize: 11 },
  cardMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    marginTop: 6,
  },
  cardMetaChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surface,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 6,
    marginTop: 4,
  },
  cardMetaText: {
    color: COLORS.textDim,
    fontSize: 11,
  },

  cardActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    paddingHorizontal: 8,
    paddingBottom: 8,
  },

  actionButtonWrapper: {
    flex: 1,
    marginRight: 8,
  },
  likeButtonWrapper: {
    justifyContent: "center",
    alignItems: "center",
  },

  actionButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },

  likeButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: COLORS.surface,
    alignItems: "center",
    justifyContent: "center",
  },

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
    fontSize: 17,
    fontWeight: "800",
  },
  detailImage: {
    width: "100%",
    height: 240,
    backgroundColor: COLORS.surface,
  },
  detailName: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 10,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
  },
  detailRowText: {
    color: COLORS.textDim,
    marginLeft: 6,
    flexShrink: 1,
    flex: 1,
  },
  detailRatingText: {
    color: COLORS.textDim,
    fontSize: 13,
    marginLeft: 8,
  },
  detailsLoadingOverlay: {
    position: "absolute",
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  customRatingBadge: {
    marginLeft: 8,
    fontSize: 11,
    color: COLORS.accent,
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

  browseHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  browseHeaderTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "900",
  },
  browseLoadingBox: {
    paddingTop: 20,
    alignItems: "center",
  },
});
