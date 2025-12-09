// app/(tabs)/foryou.tsx
// NIGHTADVISOR — FOR YOU (REALISTIC & SCALABLE 2025)
// - Utilise exactement tes JSON (rating, avis, coords)
// - Ville détectée via géoloc pour "Boîtes près de chez vous"
// - Recos réelles basées sur TOUTE la liste “Already been” + prefs (music / clientele / vibe / city)
// - Demi-étoiles + images locales (LOCAL_IMAGES)
// - Sync Search / LocalClubDetail / Rating via DeviceEventEmitter
// - Suggestions par club visité : "Parce que vous êtes allé à X" (2–3 clubs similaires)
// - Ignore toujours les clubs déjà visités

import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  DeviceEventEmitter,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

/* Firebase */
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { auth, db } from "../../firebase/firebaseConfig";
import {
  ClubPayload,
  getClubsFromList,
  getUserLists,
  ListPayload,
} from "../../firebase/lists";

/* JSON LOCAUX EXACTEMENT COMME SEARCH */
import amsterdam from "../../data/clubs/amsterdam.json";
import berlin from "../../data/clubs/berlin.json";
import buenosaires from "../../data/clubs/buenosaires.json";
import dubai from "../../data/clubs/dubai.json";
import ibiza from "../../data/clubs/ibiza.json";
import lisbon from "../../data/clubs/lisbon.json";
import london from "../../data/clubs/london.json";
import la from "../../data/clubs/losangeles.json";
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
import { GLOBAL_CLUBS, slugifyCity } from "../data/localClubResolver";

/* Images locales (exactement les mêmes IDs que Search / localClubDetail) */
import { LOCAL_IMAGES } from "../localImages";
import { useLanguage } from "../context/LanguageProvider";
import { NativeAdCard } from "../../components/ads/NativeAdCard";
import {
  NativeAdSlot,
  injectNativeAds,
  isNativeAdSlot,
} from "../utils/nativeAds";
import {
  combineForYouPrefs,
  ForYouPrefs,
  questionnaireToPrefs,
  readLocalForYouPrefs,
  writeLocalForYouPrefs,
} from "../data/forYouPreferences";

/* ========================================================================== */
/* THEME                                                                       */
/* ========================================================================== */

const COLORS = {
  bg: "#161616",
  surface: "#1D1D1D",
  surfaceElev: "#222222",
  line: "#2A2A2A",
  text: "#F5F5F5",
  textDim: "#C5CBD4",
  textMute: "#888",
  accent: "#8A2BE2",
  danger: "#F97373",
};

const fillTemplate = (
  template: string,
  replacements: Record<string, string | number>
) =>
  Object.entries(replacements).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );

const DEFAULT_DAY_LABELS: Record<string, string> = { fri: "Fri" };

/* ========================================================================== */
/* TYPES                                                                       */
/* ========================================================================== */

type LocalClubJson = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingCount?: number;
  user_ratings_total?: number;
  image?: string | null;
  tags?: {
    music?: string[];
    clientele?: string[];
    vibe?: string[];
  };
};

type CityConfig = {
  key: string; // slug interne (paris, nyc, ibiza…)
  name: string; // label affiché (“Paris”, “New York”)
  json: any; // json importé
};

type LocalClubWithCity = LocalClubJson & {
  cityKey: string;
  cityName: string;
};

export type ForYouClub = {
  id: string;
  name: string;
  address: string;
  cityKey: string; // “paris”
  city: string; // “Paris” (pour l’UI)
  lat: number;
  lng: number;
  rating: number;
  ratingCount: number;
  priceLevel: number;
  vibes: string[];
  openingDayKey: string;
  openTime: string;
  closeTime: string;
  tonightOpenTime: string;
  tags?: {
    music?: string[];
    clientele?: string[];
    vibe?: string[];
  };
};

/* ========================================================================== */
/* CITY CONFIGS                                                                */
/* ========================================================================== */

const CITY_CONFIGS: CityConfig[] = [
  { key: "paris", name: "Paris", json: paris },
  { key: "nyc", name: "New York", json: nyc },
  { key: "tokyo", name: "Tokyo", json: tokyo },
  { key: "seoul", name: "Seoul", json: seoul },
  { key: "singapore", name: "Singapore", json: singapore },
  { key: "miami", name: "Miami", json: miami },
  { key: "la", name: "Los Angeles", json: la },
  { key: "rome", name: "Rome", json: rome },
  { key: "lisbon", name: "Lisbon", json: lisbon },
  { key: "buenosaires", name: "Buenos Aires", json: buenosaires },
  { key: "milan", name: "Milan", json: milan },
  { key: "montreal", name: "Montreal", json: montreal },
  { key: "madrid", name: "Madrid", json: madrid },
  { key: "dubai", name: "Dubai", json: dubai },
  { key: "london", name: "London", json: london },
  { key: "berlin", name: "Berlin", json: berlin },
  { key: "amsterdam", name: "Amsterdam", json: amsterdam },
  { key: "ibiza", name: "Ibiza", json: ibiza },
];

/* ========================================================================== */
/* HELPERS — BUILD GLOBAL ARRAY + CITY CENTERS                                */
/* ========================================================================== */

const extractClubs = (json: any): LocalClubJson[] => {
  if (!json) return [];
  if (Array.isArray(json)) return json;
  if (Array.isArray(json.clubs)) return json.clubs;
  return [];
};

function buildAllLocalClubs(): LocalClubWithCity[] {
  const res: LocalClubWithCity[] = [];

  CITY_CONFIGS.forEach((cfg) => {
    const clubs = extractClubs(cfg.json);
    clubs.forEach((c) => {
      res.push({
        id: c.id,
        name: c.name,
        address: c.address,
        lat: c.lat,
        lng: c.lng,
        rating: typeof c.rating === "number" ? c.rating : 0,
        ratingCount:
          typeof c.ratingCount === "number"
            ? c.ratingCount
            : typeof c.user_ratings_total === "number"
            ? c.user_ratings_total
            : 0,
        user_ratings_total:
          typeof c.user_ratings_total === "number" ? c.user_ratings_total : 0,
        image: c.image,
        tags: c.tags,
        cityKey: cfg.key,
        cityName: cfg.name,
      });
    });
  });

  return res;
}

const CURATED_LOCAL_CLUBS: LocalClubWithCity[] = buildAllLocalClubs();

const GLOBAL_LOCAL_CLUBS: LocalClubWithCity[] = GLOBAL_CLUBS.map((club) => {
  const cityName = club.city || "Global";
  return {
    id: club.id,
    name: club.name,
    address: club.address,
    lat: club.lat,
    lng: club.lng,
    rating: typeof club.rating === "number" ? club.rating : 0,
    ratingCount:
      typeof club.user_ratings_total === "number"
        ? club.user_ratings_total
        : 0,
    user_ratings_total:
      typeof club.user_ratings_total === "number"
        ? club.user_ratings_total
        : 0,
    image: undefined,
    tags: club.tags,
    cityKey: slugifyCity(cityName),
    cityName,
  };
});

const ALL_LOCAL_CLUBS: LocalClubWithCity[] = [
  ...CURATED_LOCAL_CLUBS,
  ...GLOBAL_LOCAL_CLUBS,
];

type CityCenter = {
  key: string;
  name: string;
  lat: number;
  lng: number;
};

function buildCityCenters(source: LocalClubWithCity[]): CityCenter[] {
  const map: Record<
    string,
    { latSum: number; lngSum: number; count: number; name: string }
  > = {};

  const allowedKeys = new Set(CITY_CONFIGS.map((cfg) => cfg.key));

  source.forEach((c) => {
    if (!allowedKeys.has(c.cityKey)) return;
    if (!map[c.cityKey]) {
      map[c.cityKey] = {
        latSum: 0,
        lngSum: 0,
        count: 0,
        name: c.cityName,
      };
    }
    map[c.cityKey].latSum += c.lat;
    map[c.cityKey].lngSum += c.lng;
    map[c.cityKey].count += 1;
  });

  return Object.keys(map).map((key) => {
    const entry = map[key];
    return {
      key,
      name: entry.name,
      lat: entry.latSum / entry.count,
      lng: entry.lngSum / entry.count,
    };
  });
}

const CITY_CENTERS: CityCenter[] = buildCityCenters(CURATED_LOCAL_CLUBS);

const distance = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const dLat = lat1 - lat2;
  const dLng = lng1 - lng2;
  return Math.sqrt(dLat * dLat + dLng * dLng);
};

/* ========================================================================== */
/* STAR RATING (DEMI-ÉTOILES)                                                 */
/* ========================================================================== */

const StarRating = ({
  rating,
  size = 13,
}: {
  rating?: number | null;
  size?: number;
}) => {
  if (rating == null || rating <= 0) return null;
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
            style={{ marginLeft: i === 1 ? 0 : 2 }}
          />
        );
      })}
    </View>
  );
};

/* ========================================================================== */
/* IMAGE BUILDER                                                              */
/* ========================================================================== */

const buildLocalImageSource = (club: ForYouClub) => {
  const local = LOCAL_IMAGES[club.id];
  if (local) return local;

  // fallback visuel si jamais l'ID n'est pas dans LOCAL_IMAGES
  return {
    uri: "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop",
  };
};

/* ========================================================================== */
/* ENRICH LOCAL CLUB (PAS DE RANDOM SUR LES NOTES)                            */
/* ========================================================================== */

function enrichLocalClub(c: LocalClubWithCity): ForYouClub {
  const rating = typeof c.rating === "number" ? c.rating : 0;
  const ratingCount =
    typeof c.ratingCount === "number"
      ? c.ratingCount
      : typeof c.user_ratings_total === "number"
      ? c.user_ratings_total
      : 0;

  // priceLevel simple basé sur la note (déter.)
  let priceLevel = 2;
  if (rating >= 4.5) priceLevel = 3;
  if (rating <= 3.5 && rating > 0) priceLevel = 1;

  // vibes → on utilise d'abord les tags du JSON, sinon heuristique propre
  let vibes: string[] = [];
  if (c.tags?.vibe && Array.isArray(c.tags.vibe) && c.tags.vibe.length > 0) {
    vibes = c.tags.vibe;
  } else if (c.tags?.music && Array.isArray(c.tags.music)) {
    vibes = c.tags.music.slice(0, 3);
  } else {
    if (rating >= 4.5) vibes.push("Premium");
    if (rating >= 4.2 && rating < 4.5) vibes.push("Trendy");
    if (rating >= 3.8 && rating < 4.2) vibes.push("Student");
  }

  if (vibes.length === 0) {
    vibes = ["Nightclub"];
  }

  // horaires : déterministes, par ville
  let openTime = "23:00";
  let closeTime = "05:00";

  switch (c.cityKey) {
    case "ibiza":
    case "miami":
      openTime = "00:00";
      closeTime = "06:00";
      break;
    case "berlin":
      openTime = "23:59";
      closeTime = "08:00";
      break;
    case "paris":
    default:
      openTime = "23:00";
      closeTime = "05:00";
      break;
  }

  return {
    id: c.id,
    name: c.name,
    address: c.address,
    cityKey: c.cityKey,
    city: c.cityName,
    lat: c.lat,
    lng: c.lng,
    rating,
    ratingCount,
    priceLevel,
    vibes,
    openingDayKey: "fri",
    openTime,
    closeTime,
    tonightOpenTime: openTime,
    tags: c.tags,
  };
}

// Version enrichie globale (pour retrouver facilement un club par ID)
const ALL_ENRICHED_CLUBS: ForYouClub[] = ALL_LOCAL_CLUBS.map(enrichLocalClub);

const getEnrichedClubById = (id: string): ForYouClub | null => {
  const found = ALL_ENRICHED_CLUBS.find((c) => c.id === id);
  return found || null;
};

/* ========================================================================== */
/* PREF SCORE (utilise prefs ForYou)                                          */
/* ========================================================================== */

function computePreferenceScore(
  club: ForYouClub,
  prefs: ForYouPrefs | null
): number {
  if (!prefs) return club.rating || 0;

  let score = (club.rating || 0) * 2;

  const cityKeyLower = club.city.toLowerCase();
  score += (prefs.cities[cityKeyLower] || 0) * 1.8;

  const tags = club.tags || {};

  const addBucket = (
    values: string[] | undefined,
    bucket: Record<string, number>,
    weight: number
  ) => {
    if (!Array.isArray(values)) return;
    values.forEach((v) => {
      const key = v.toLowerCase();
      score += (bucket[key] || 0) * weight;
    });
  };

  addBucket(tags.music, prefs.music, 1.4);
  addBucket(tags.clientele, prefs.clientele, 1.3);
  addBucket(tags.vibe, prefs.vibe, 1.1);

  return score;
}

/* ========================================================================== */
/* TAG SIMILARITY (multi clubs visités → autres clubs)                        */
/* ========================================================================== */

function computeTagSimilarity(
  base: ForYouClub | null,
  candidate: ForYouClub
): number {
  if (!base) return 0;

  const baseTags = base.tags || {};
  const candTags = candidate.tags || {};

  const scoreField = (
    a: string[] | undefined,
    b: string[] | undefined,
    perMatchWeight: number
  ) => {
    if (!Array.isArray(a) || !Array.isArray(b)) return 0;
    const setB = new Set(b.map((x) => x.toLowerCase()));
    let matches = 0;
    a.forEach((x) => {
      if (setB.has(x.toLowerCase())) matches += 1;
    });
    if (matches === 0) return 0;
    return matches * perMatchWeight;
  };

  let score = 0;

  // Music = ultra important
  score += scoreField(baseTags.music, candTags.music, 4);

  // Clientèle = important
  score += scoreField(baseTags.clientele, candTags.clientele, 3);

  // Vibe = bonus
  score += scoreField(baseTags.vibe, candTags.vibe, 2);

  // Même ville = bonus fort
  if (base.cityKey === candidate.cityKey) {
    score += 3;
  }

  // Prix proche = petit bonus
  if (Math.abs(base.priceLevel - candidate.priceLevel) <= 1) {
    score += 0.5;
  }

  return score;
}

/* ========================================================================== */
/* COMPONENT PRINCIPAL                                                        */
/* ========================================================================== */

export default function ForYouScreen() {
  const router = useRouter();
  const { t, translateLiteral } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );

  const getOpeningBadge = useCallback(
    (club: ForYouClub) => {
      const key = club.openingDayKey || "fri";
      const dayLabel = t(
        `foryou.days.${key}`,
        DEFAULT_DAY_LABELS[key] || key.toUpperCase()
      );
      return fillTemplate(
        t("foryou.openingBadge", "{{day}} · {{open}} - {{close}}"),
        {
          day: dayLabel,
          open: club.openTime,
          close: club.closeTime,
        }
      );
    },
    [t]
  );

  const [userId, setUserId] = useState<string | null>(null);
  const [hasCloudProfile, setHasCloudProfile] = useState(false);

  const [visitedList, setVisitedList] = useState<ListPayload | null>(null);
  const [visitedClubs, setVisitedClubs] = useState<ClubPayload[]>([]);
  const [visitedClubIds, setVisitedClubIds] = useState<string[]>([]);

  const [forYouPrefs, setForYouPrefs] = useState<ForYouPrefs | null>(null);

  /* USER + LISTES INIT ===================================================== */

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      try {
        let uid: string;
        setHasCloudProfile(Boolean(fbUser));

        if (fbUser) {
          uid = fbUser.uid;
        } else {
          let local = await AsyncStorage.getItem("na_device_id");
          if (!local) {
            local = "user_" + Date.now().toString(36);
            await AsyncStorage.setItem("na_device_id", local);
          }
          uid = local;
        }

        setUserId(uid);

        const lists = await getUserLists(uid);

        const visited =
          (lists.find(
            (l: any) =>
              l.kind === "visited" ||
              (l.title || "").toLowerCase() === "visited" ||
              (l.title || "").toLowerCase() === "already been"
          ) as ListPayload | undefined) || null;

        setVisitedList(visited);

        if (visited) {
          const clubs = await getClubsFromList(visited.id);
          setVisitedClubs(clubs);
          setVisitedClubIds(
            clubs.map((c: any) => c.placeId || c.id)
          );
        } else {
          setVisitedClubs([]);
          setVisitedClubIds([]);
        }

        const localPrefs = await readLocalForYouPrefs();
        setForYouPrefs(localPrefs);
      } catch (e) {
        console.log("init ForYou error:", e);
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!userId || !hasCloudProfile) return;
    let cancelled = false;

    const unsub = onSnapshot(doc(db, "users", userId), (snap) => {
      const data = snap.data() || {};
      const remotePrefs = combineForYouPrefs(data?.forYouProfile);
      const quizPrefs = questionnaireToPrefs(data?.preferences);
      readLocalForYouPrefs().then((local) => {
        if (cancelled) return;
        const merged = combineForYouPrefs(quizPrefs, remotePrefs, local);
        setForYouPrefs(merged);
        void writeLocalForYouPrefs(merged);
      });
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [userId, hasCloudProfile]);

  /* DERNIER CLUB VISITÉ (pour fallback ville) ============================== */

  const lastVisitedClub = useMemo(() => {
    if (!visitedClubs || visitedClubs.length === 0) return null;
    return visitedClubs[visitedClubs.length - 1];
  }, [visitedClubs]);

  /* SYNC GLOBAL (Search / LocalClubDetail / Rating) ========================= */

  const reloadForYou = useCallback(async () => {
    try {
      if (!userId) return;

      const lists = await getUserLists(userId);

      const visited =
        (lists.find(
          (l: any) =>
            l.kind === "visited" ||
            (l.title || "").toLowerCase() === "visited" ||
            (l.title || "").toLowerCase() === "already been"
        ) as ListPayload | undefined) || null;

      setVisitedList(visited);

      if (visited) {
        const clubs = await getClubsFromList(visited.id);
        setVisitedClubs(clubs);
        setVisitedClubIds(
          clubs.map((c: any) => c.placeId || c.id)
        );
      } else {
        setVisitedClubs([]);
        setVisitedClubIds([]);
      }

      let nextPrefs: ForYouPrefs;
      if (hasCloudProfile) {
        const snap = await getDoc(doc(db, "users", userId));
        const data = snap.data() || {};
        const remote = combineForYouPrefs(data?.forYouProfile);
        const quizBoost = questionnaireToPrefs(data?.preferences);
        const local = await readLocalForYouPrefs();
        nextPrefs = combineForYouPrefs(quizBoost, remote, local);
        await writeLocalForYouPrefs(nextPrefs);
      } else {
        nextPrefs = await readLocalForYouPrefs();
      }
      setForYouPrefs(nextPrefs);
    } catch (e) {
      console.log("reload ForYou error:", e);
    }
  }, [userId, hasCloudProfile]);

  useEffect(() => {
    const s1 = DeviceEventEmitter.addListener("na_refresh_all", reloadForYou);
    const s2 = DeviceEventEmitter.addListener("na_global_update", reloadForYou);
    const s3 = DeviceEventEmitter.addListener(
      "na_local_state_update",
      reloadForYou
    );

    return () => {
      s1.remove();
      s2.remove();
      s3.remove();
    };
  }, [reloadForYou]);

  /* LOCATION =============================================================== */

  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [locationError, setLocationError] = useState<string | null>(null);

  const fetchLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setLocationError(
          t("foryou.location.enable", "Enable location services to see clubs around you.")
        );
        setLocation(null);
        return;
      }

      const pos = await Location.getCurrentPositionAsync({});
      setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setLocationError(null);
    } catch (e) {
      console.log("Location error:", e);
      setLocationError(
        t("foryou.location.error", "We couldn't get your location. Please try again.")
      );
    }
  }, [t]);

  useEffect(() => {
    fetchLocation();
  }, [fetchLocation]);

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    try {
      setRefreshing(true);
      await Promise.all([reloadForYou(), fetchLocation()]);
    } catch (e) {
      console.log("ForYou refresh error:", e);
    } finally {
      setRefreshing(false);
    }
  }, [fetchLocation, reloadForYou]);

  /* NEARBY (VILLE LA PLUS PROCHE) ========================================== */

  const [nearby, setNearby] = useState<ForYouClub[]>([]);
  const [loadingNearby, setLoadingNearby] = useState(true);

  useEffect(() => {
    setLoadingNearby(true);

    try {
      let activeCityKey: string | null = null;

      if (location) {
        // 1) On choisit la ville dont le CENTRE est le plus proche du user
        let bestKey = CITY_CENTERS[0]?.key ?? "paris";
        let bestDist = Number.POSITIVE_INFINITY;

        CITY_CENTERS.forEach((c) => {
          const d = distance(location.lat, location.lng, c.lat, c.lng);
          if (d < bestDist) {
            bestDist = d;
            bestKey = c.key;
          }
        });

        activeCityKey = bestKey;
      } else if (lastVisitedClub?.city) {
        // 2) Pas de location → on se base sur la ville du dernier club visité
        const visitedCityLower = (lastVisitedClub.city || "").toLowerCase();
        const match = CITY_CONFIGS.find(
          (c) => c.name.toLowerCase() === visitedCityLower
        );
        activeCityKey = match?.key || "paris";
      } else {
        // 3) Fallback global → Paris
        activeCityKey = "paris";
      }

      const cityClubs = ALL_LOCAL_CLUBS.filter(
        (c) => c.cityKey === activeCityKey
      );

      if (cityClubs.length === 0) {
        setNearby([]);
        setLoadingNearby(false);
        return;
      }

      // On enrichit avec les infos ForYouClub
      let enriched = cityClubs.map(enrichLocalClub);

      let ordered: ForYouClub[] = [];

      if (location) {
        ordered = [...enriched].sort((a, b) => {
          const da = distance(a.lat, a.lng, location.lat!, location.lng!);
          const db = distance(b.lat, b.lng, location.lat!, location.lng!);
          return da - db;
        });
      } else {
        ordered = enriched
          .map((club) => ({
            club,
            score: computePreferenceScore(club, forYouPrefs),
          }))
          .sort((a, b) => b.score - a.score)
          .map((x) => x.club);
      }

      setNearby(ordered.slice(0, 20));
    } catch (e) {
      console.log("nearby error:", e);
      setNearby([]);
    }

    setLoadingNearby(false);
  }, [location, forYouPrefs, lastVisitedClub]);

  /* RECOMMENDATIONS MULTI CLUBS ============================================ */

  const [multiRecommended, setMultiRecommended] = useState<
    { base: ForYouClub; suggestions: ForYouClub[] }[]
  >([]);
  const [loadingReco, setLoadingReco] = useState(true);
  const MIN_RECOMMENDED = 2;
  const MAX_RECOMMENDED = 3;

  const buildSuggestionsForBase = useCallback(
    (base: ForYouClub, visitedSet: Set<string>) => {
      const sameCityPool = ALL_ENRICHED_CLUBS.filter(
        (c) =>
          c.id !== base.id &&
          ((c.cityKey && c.cityKey === base.cityKey) ||
            (c.city &&
              base.city &&
              c.city.toLowerCase() === base.city.toLowerCase()))
      );

      if (!sameCityPool.length) {
        return [];
      }

      const scoredPool = sameCityPool.map((club) => {
        let score = computePreferenceScore(club, forYouPrefs);
        score += computeTagSimilarity(base, club);
        score += (club.rating || 0) * 0.5;
        return { club, score };
      });

      const freshSuggestions = scoredPool
        .filter((item) => !visitedSet.has(item.club.id))
        .sort((a, b) => b.score - a.score)
        .map((item) => item.club);

      const picks: ForYouClub[] = [];
      for (const sug of freshSuggestions) {
        if (picks.length >= MAX_RECOMMENDED) break;
        picks.push(sug);
      }

      if (picks.length < MAX_RECOMMENDED) {
        const fallback = scoredPool
          .map((item) => item.club)
          .filter(
            (club) => !picks.some((existing) => existing.id === club.id)
          )
          .sort(
            (a, b) =>
              (b.rating || 0) - (a.rating || 0) ||
              (b.ratingCount || 0) - (a.ratingCount || 0)
          );

        for (const extra of fallback) {
          if (picks.length >= MAX_RECOMMENDED) break;
          picks.push(extra);
        }
      }

      return picks.length >= MIN_RECOMMENDED
        ? picks.slice(0, MAX_RECOMMENDED)
        : picks;
    },
    [forYouPrefs]
  );

  useEffect(() => {
    setLoadingReco(true);

    try {
      if (!visitedClubs.length) {
        setMultiRecommended([]);
        setLoadingReco(false);
        return;
      }

      const visitedSet = new Set(visitedClubIds);

      const bases = [...visitedClubs];

      const groups: { base: ForYouClub; suggestions: ForYouClub[] }[] = [];

      bases.forEach((rawBase) => {
        const baseId = (rawBase as any).placeId || rawBase.id || "";
        const baseEnriched = baseId ? getEnrichedClubById(baseId) : null;
        if (!baseEnriched) return;

        const picks = buildSuggestionsForBase(baseEnriched, visitedSet);
        if (!picks.length) return;

        groups.push({
          base: baseEnriched,
          suggestions: picks,
        });
      });

      const lastVisitedPref = forYouPrefs?.lastVisited;

      if (!groups.length && lastVisitedPref?.cityKey) {
        const fallback =
          getEnrichedClubById(lastVisitedPref.clubId || "") ||
          ALL_ENRICHED_CLUBS.find(
            (c) =>
              c.cityKey === lastVisitedPref.cityKey ||
              c.city === lastVisitedPref.cityName
          );

        if (fallback) {
          const picks = buildSuggestionsForBase(fallback, visitedSet);

          if (picks.length) {
            groups.push({
              base: fallback,
              suggestions: picks,
            });
          }
        }
      }

      setMultiRecommended(groups);
    } catch (e) {
      console.log("reco error:", e);
      setMultiRecommended([]);
    }

    setLoadingReco(false);
  }, [visitedClubs, visitedClubIds, forYouPrefs, buildSuggestionsForBase]);

  /* FUTURE EVENTS ========================================================== */

  const [futureEvents, setFutureEvents] = useState<ForYouClub[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);

  useEffect(() => {
    if (!nearby.length) {
      setFutureEvents([]);
      setLoadingEvents(false);
      return;
    }

    setLoadingEvents(true);

    try {
      const scored = nearby
        .map((c) => ({
          club: c,
          score: computePreferenceScore(c, forYouPrefs) + c.rating,
        }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.club);

      setFutureEvents(scored.slice(0, 10));
    } catch (e) {
      console.log("events error:", e);
      setFutureEvents([]);
    }

    setLoadingEvents(false);
  }, [nearby, forYouPrefs]);

  const nearbyWithAds = useMemo(
    () => injectNativeAds(nearby, "foryou-nearby"),
    [nearby]
  );

  const recommendedGroupsWithAds = useMemo(
    () => injectNativeAds(multiRecommended, "foryou-recommended", [2, 3]),
    [multiRecommended]
  );

  const eventsWithAds = useMemo(
    () => injectNativeAds(futureEvents, "foryou-events"),
    [futureEvents]
  );

  /* NAVIGATION DETAIL LOCAL =============================================== */

  const openClubDetail = (club: ForYouClub) => {
    router.push({
      pathname: "/localClubDetail",
      params: { localId: club.id },
    });
  };

  /* ====================================================================== */
  /* SOUS-COMPOS — HEADER, CARDS                                            */
  /* ====================================================================== */

  const SectionHeader = ({ title }: { title: string }) => (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{localize(title)}</Text>
    </View>
  );

  const SmallCard = ({ club }: { club: ForYouClub }) => {
    const imageSource = buildLocalImageSource(club);

    return (
      <Pressable style={styles.smallCard} onPress={() => openClubDetail(club)}>
        <Image source={imageSource} style={styles.smallCardImage} />

        <View style={styles.smallCardBody}>
          <Text numberOfLines={1} style={styles.smallCardName}>
            {club.name}
          </Text>

          <Text numberOfLines={1} style={styles.smallCardSubtitle}>
            {club.city}
          </Text>

          <View style={styles.smallRow}>
            <View style={styles.ratingRow}>
              <StarRating rating={club.rating} size={11} />
              <Text style={styles.ratingText}>
                {club.rating.toFixed(1)}{" "}
                {club.ratingCount ? `(${club.ratingCount})` : ""}
              </Text>
            </View>

            <Text style={styles.priceText}>{"€".repeat(club.priceLevel)}</Text>
          </View>
        </View>
      </Pressable>
    );
  };

  const renderNearbyItem = ({
    item,
    index,
  }: {
    item: ForYouClub | NativeAdSlot;
    index: number;
  }) => {
    if (isNativeAdSlot(item)) {
      return (
        <View style={styles.smallAdCard}>
          <NativeAdCard slotId={item.slotId} />
        </View>
      );
    }
    return <SmallCard club={item} />;
  };

  const nearbyKeyExtractor = (
    item: ForYouClub | NativeAdSlot,
    index: number
  ) => (isNativeAdSlot(item) ? item.id : `${item.id}_${index}`);

  const LargeCard = ({ club }: { club: ForYouClub }) => {
    const imageSource = buildLocalImageSource(club);
    const openingBadge = getOpeningBadge(club);

    return (
      <Pressable style={styles.largeCard} onPress={() => openClubDetail(club)}>
        <Image source={imageSource} style={styles.largeCardImage} />

        <View style={styles.largeCardBody}>
          <Text numberOfLines={1} style={styles.largeCardTitle}>
            {club.name}
          </Text>

          <Text numberOfLines={1} style={styles.largeCardSubtitle}>
            {club.city}
          </Text>

          <View style={styles.largeInfoRow}>
            <View style={styles.ratingRow}>
              <StarRating rating={club.rating} size={12} />
              <Text style={styles.ratingText}>
                {club.rating.toFixed(1)}{" "}
                {club.ratingCount ? `(${club.ratingCount})` : ""}
              </Text>
            </View>

            <Text style={styles.openingBadge}>{openingBadge}</Text>
          </View>

          {club.vibes.length > 0 && (
            <View style={styles.vibesRow}>
              {club.vibes.slice(0, 3).map((v) => (
                <View key={v} style={styles.vibeChip}>
                  <Text style={styles.vibeText}>{v}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  const EventCard = ({ club }: { club: ForYouClub }) => {
    const imageSource = buildLocalImageSource(club);
    const subtitle = fillTemplate(
      t(
        "foryou.event.subtitle",
        "Don't miss this night — doors open at {{time}}."
      ),
      { time: club.tonightOpenTime }
    );

    return (
      <Pressable style={styles.eventCard} onPress={() => openClubDetail(club)}>
        <Image source={imageSource} style={styles.eventImage} />

        <View style={styles.eventBody}>
          <Text numberOfLines={1} style={styles.eventTitle}>
            {club.name}
          </Text>

          <View style={styles.ratingRow}>
            <StarRating rating={club.rating} size={11} />
            <Text style={styles.ratingText}>
              {club.rating.toFixed(1)}{" "}
              {club.ratingCount ? `(${club.ratingCount})` : ""}
            </Text>
          </View>

          <Text numberOfLines={2} style={styles.eventSubtitle}>
            {subtitle}
          </Text>

          <Text style={styles.eventMeta}>
            {localize("Top-rated near you")}
          </Text>
        </View>
      </Pressable>
    );
  };

  const renderEventItem = ({
    item,
    index,
  }: {
    item: ForYouClub | NativeAdSlot;
    index: number;
  }) => {
    if (isNativeAdSlot(item)) {
      return (
        <View style={styles.eventAdCard}>
          <NativeAdCard slotId={item.slotId} />
        </View>
      );
    }
    return <EventCard club={item} />;
  };

  const eventKeyExtractor = (
    item: ForYouClub | NativeAdSlot,
    index: number
  ) => (isNativeAdSlot(item) ? item.id : `${item.id}_${index}`);

  /* ====================================================================== */
  /* RENDER                                                                  */
  /* ====================================================================== */

  return (
    <SafeAreaView style={styles.root}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 130 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.textMute}
          />
        }
      >
        <Text style={styles.screenTitle}>{localize("FOR YOU")}</Text>

        {/* NEARBY */}
        <SectionHeader title="Clubs near you" />

        {locationError && (
          <Text style={styles.infoText}>{locationError}</Text>
        )}

        {loadingNearby ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={COLORS.textDim} />
          </View>
        ) : nearby.length === 0 ? (
          <Text style={styles.infoText}>
            {localize("No clubs detected around you yet.")}
          </Text>
        ) : (
          <FlatList
            style={styles.nearbyList}
            data={nearbyWithAds}
            horizontal
            keyExtractor={nearbyKeyExtractor}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            renderItem={renderNearbyItem}
          />
        )}

        {nearby.length > 0 && (
          <View style={[styles.nativeAdFullWidth, { marginTop: 8 }]}>
            <NativeAdCard slotId="foryou-nearby-gap" />
          </View>
        )}

        {/* RECOMMENDED */}
        <SectionHeader title="Suggested for you" />

        {!visitedClubs.length ? (
          <Text style={styles.infoText}>
            {localize(
              "Mark a club as “Already been” in Search to unlock suggestions."
            )}
          </Text>
        ) : loadingReco ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={COLORS.textDim} />
          </View>
        ) : !multiRecommended.length ? (
          <Text style={styles.infoText}>
            {localize("No similar clubs here yet.")}
          </Text>
        ) : (
          <View style={{ paddingHorizontal: 16 }}>
            {recommendedGroupsWithAds.map((group, groupIndex) =>
              isNativeAdSlot(group) ? (
                <View
                  key={group.id}
                  style={[styles.nativeAdFullWidth, { marginBottom: 18 }]}
                >
                  <NativeAdCard slotId={group.slotId} />
                </View>
              ) : (
                <View key={group.base.id} style={{ marginBottom: 18 }}>
                  <Text style={styles.baseClubLabel}>
                    {localize("Because you went to ")}
                    <Text style={styles.baseClubName}>
                      {group.base.name}
                    </Text>
                  </Text>

                  {group.suggestions.map((club) => (
                    <LargeCard
                      key={`${group.base.id}_${club.id}`}
                      club={club}
                    />
                  ))}
                </View>
              )
            )}
          </View>
        )}

        {/* EVENTS */}
        <SectionHeader title="Don't miss" />

        {loadingEvents ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={COLORS.textDim} />
          </View>
        ) : futureEvents.length === 0 ? (
          <Text style={styles.infoText}>
            {localize("No big nights detected right now.")}
          </Text>
        ) : (
          <FlatList
            horizontal
            data={eventsWithAds}
            keyExtractor={eventKeyExtractor}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 12,
            }}
            renderItem={renderEventItem}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/* ========================================================================== */
/* STYLES                                                                      */
/* ========================================================================== */

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },

  screenTitle: {
    color: COLORS.text,
    fontSize: 28,
    fontWeight: "900",
    paddingHorizontal: 16,
    paddingTop: 10,
  },

  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },

  infoText: {
    color: COLORS.textMute,
    fontSize: 13,
    paddingHorizontal: 16,
    marginVertical: 4,
  },

  centerBox: {
    paddingVertical: 22,
    alignItems: "center",
  },

  nearbyList: {
    height: 190,
  },

  /* SMALL CARD */
  smallCard: {
    width: 150,
    marginRight: 12,
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 16,
    overflow: "hidden",
    height: 190,
  },
  smallAdCard: {
    width: 150,
    marginRight: 12,
  },

  smallCardImage: {
    width: "100%",
    height: 85,
    backgroundColor: COLORS.surface,
  },

  smallCardBody: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    flex: 1,
    justifyContent: "space-between",
  },

  smallCardName: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: "700",
  },

  smallCardSubtitle: {
    color: COLORS.textMute,
    fontSize: 11,
    marginTop: 2,
  },

  smallRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },

  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  ratingText: {
    color: COLORS.textDim,
    fontSize: 11,
    marginLeft: 4,
  },

  priceText: {
    color: COLORS.textDim,
    fontSize: 11,
  },

  /* LARGE CARD */
  largeCard: {
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 18,
    overflow: "hidden",
    marginBottom: 12,
  },

  largeCardImage: {
    width: "100%",
    height: 150,
    backgroundColor: COLORS.surface,
  },

  largeCardBody: {
    padding: 10,
  },

  largeCardTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: "800",
  },

  largeCardSubtitle: {
    color: COLORS.textMute,
    fontSize: 12,
    marginTop: 2,
  },

  largeInfoRow: {
    flexDirection: "row",
    marginTop: 6,
    justifyContent: "space-between",
    alignItems: "center",
  },

  openingBadge: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: "700",
  },

  vibesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 6,
  },

  vibeChip: {
    backgroundColor: COLORS.surface,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginRight: 6,
    marginTop: 4,
  },

  vibeText: {
    color: COLORS.textDim,
    fontSize: 11,
  },

  /* EVENT CARD */
  eventCard: {
    width: 220,
    marginRight: 16,
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 20,
    overflow: "hidden",
  },
  eventAdCard: {
    width: 220,
    marginRight: 16,
  },

  eventImage: {
    width: "100%",
    height: 110,
    backgroundColor: COLORS.surface,
  },

  eventBody: {
    padding: 10,
  },

  eventTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: "800",
  },

  eventSubtitle: {
    color: COLORS.textMute,
    fontSize: 12,
    marginTop: 2,
  },

  eventMeta: {
    color: COLORS.textDim,
    fontSize: 11,
    marginTop: 4,
  },
  nativeAdFullWidth: {
    width: "100%",
  },

  /* BASE CLUB LABEL (Suggestions) */
  baseClubLabel: {
    color: COLORS.textDim,
    fontSize: 12,
    marginBottom: 4,
  },
  baseClubName: {
    color: COLORS.text,
    fontWeight: "800",
  },
});
