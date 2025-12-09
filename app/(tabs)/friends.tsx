// app/(tabs)/friends.tsx
// 🔥 NIGHTADVISOR — FRIENDS (Firestore-connected, Snapchat-style friendships)

import { Ionicons } from "@expo/vector-icons";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
    Animated,
    Easing,
    FlatList,
    Image,
    Modal,
    Platform,
    Pressable,
    RefreshControl,
    SafeAreaView,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import {
    collection,
    collectionGroup,
    query as fsQuery,
    onSnapshot,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "../../firebase/firebaseConfig";
import clubsData from "../../data/clubs/all.json";
import {
    FriendshipStatus,
    acceptFriendRequest,
    cancelFriendRequest,
    listenToFriends,
    listenToFriendshipStatus,
    sendFriendRequest,
} from "../../firebase/friends";
import { Post, listenToFeed } from "../../firebase/posts";
import { useLanguage } from "../context/LanguageProvider";
import type { SupportedLanguage } from "../../constants/translations";
import { NativeAdCard } from "../../components/ads/NativeAdCard";
import {
  NativeAdSlot,
  injectNativeAds,
  isNativeAdSlot,
} from "../utils/nativeAds";

/* -------------------------------------------------------------------------- */
/*                                   THEME                                    */
/* -------------------------------------------------------------------------- */

const COLORS = {
  bg: "#000000",
  surface: "#0A0F14",
  surface2: "#0F1520",
  line: "#1A2230",
  text: "#E8EEF6",
  textDim: "#A6B4C2",
  textMute: "#6E7D90",
  accent: "#8A2BE2",
  green: "#22C55E",
};

type ClubEntry = {
  id: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  shortFormattedAddress?: string;
};

const clubNameMap: Record<string, string> = (clubsData as ClubEntry[]).reduce(
  (acc, entry) => {
    const label =
      entry.displayName?.text ??
      entry.shortFormattedAddress ??
      entry.formattedAddress ??
      "Club";
    acc[entry.id] = label;
    return acc;
  },
  {} as Record<string, string>
);

const fillTemplate = (
  template: string,
  replacements: Record<string, string | number>
) =>
  Object.entries(replacements).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );

/* -------------------------------------------------------------------------- */
/*                                   TYPES                                    */
/* -------------------------------------------------------------------------- */

type UserDoc = {
  uid: string;
  displayName?: string;
  name?: string;
  username?: string;
  city?: string;
  avatarUrl?: string;
  photoURL?: string;
  avatar?: string;
  bio?: string;
  [key: string]: any;
};

type ReviewDoc = {
  id: string;
  authorId: string;
  clubId?: string;
  clubName?: string;
  club?: string;
  city?: string;
  text?: string;
  createdAt?: any;
};

type FriendClub = {
  id: string;
  club: string;
  city: string;
  image: string;
  friendRating: number;
  globalRating: number;
};

/**
 * Clubs + ratings pour Friend Profile
 * 👉 Tu pourras remplacer ça par des données Firestore plus tard
 */
const FRIEND_CLUBS: Record<string, FriendClub[]> = {
  marie_d: [
    {
      id: "mc1",
      club: "Le Sucre",
      city: "Lyon",
      image:
        "https://images.unsplash.com/photo-1543900694-133f37abaaa5?q=80&w=1200&auto=format&fit=crop",
      friendRating: 4.5,
      globalRating: 4.3,
    },
    {
      id: "mc2",
      club: "Badaboum",
      city: "Paris",
      image:
        "https://images.unsplash.com/photo-1559386484-97dfc0e15539?q=80&w=1200&auto=format&fit=crop",
      friendRating: 4,
      globalRating: 4.2,
    },
    {
      id: "mc3",
      club: "Aqua",
      city: "Paris",
      image:
        "https://images.unsplash.com/photo-1547314306-0b3f1b54f40c?q=80&w=1200&auto=format&fit=crop",
      friendRating: 3.5,
      globalRating: 3.9,
    },
  ],
  alex_h: [
    {
      id: "ac1",
      club: "Rex Club",
      city: "Paris",
      image:
        "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop",
      friendRating: 5,
      globalRating: 4.6,
    },
    {
      id: "ac2",
      club: "Aqua",
      city: "Paris",
      image:
        "https://images.unsplash.com/photo-1547314306-0b3f1b54f40c?q=80&w=1200&auto=format&fit=crop",
      friendRating: 4,
      globalRating: 3.9,
    },
  ],
  eva_l: [
    {
      id: "ec1",
      club: "Aqua",
      city: "Paris",
      image:
        "https://images.unsplash.com/photo-1521337577765-335fdc5a1d7e?q=80&w=1200&auto=format&fit=crop",
      friendRating: 4.5,
      globalRating: 3.9,
    },
    {
      id: "ec2",
      club: "Badaboum",
      city: "Paris",
      image:
        "https://images.unsplash.com/photo-1561214078-f3247647fc5e?q=80&w=1200&auto=format&fit=crop",
      friendRating: 4,
      globalRating: 4.2,
    },
  ],
};

/* -------------------------------------------------------------------------- */
/*                                  HELPERS                                   */
/* -------------------------------------------------------------------------- */

const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const isSameDay = (d1: Date, d2: Date) => isoDay(d1) === isoDay(d2);

function timestampToDate(value: any): Date {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (typeof value === "string") return new Date(value);
  if (typeof value === "number") return new Date(value);
  if (value?.toDate) return value.toDate();
  return new Date();
}

function formatHHmm(date: Date) {
  const h = date.getHours();
  const m = date.getMinutes();
  return `${pad2(h)}:${pad2(m)}`;
}

function formatRelative(
  date: Date,
  now = new Date(),
  lang: SupportedLanguage = "en"
) {
  const diffMs = now.getTime() - date.getTime();
  const s = Math.max(0, Math.floor(diffMs / 1000));
  const prefix = lang === "fr" ? "il y a " : "";
  const suffix = lang === "fr" ? "" : " ago";
  const units =
    lang === "fr"
      ? { s: " s", m: " min", h: " h", d: " j" }
      : { s: "s", m: "m", h: "h", d: "d" };

  if (s < 60) return `${prefix}${s}${units.s}${suffix}`;
  const min = Math.floor(s / 60);
  if (min < 60) return `${prefix}${min}${units.m}${suffix}`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${prefix}${h}${units.h}${suffix}`;
  const d = Math.floor(h / 24);
  return `${prefix}${d}${units.d}${suffix}`;
}

function fmtDate(d: Date, lang: SupportedLanguage = "en") {
  const locale = lang === "fr" ? "fr-FR" : "en-GB";
  return d.toLocaleDateString(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** ⭐ Rating avec demi-étoiles */
const StarRating = ({
  rating,
  size = 14,
}: {
  rating: number;
  size?: number;
}) => {
  const stars = [];
  for (let i = 1; i <= 5; i++) {
    let name: keyof typeof Ionicons.glyphMap = "star-outline";
    if (rating >= i) {
      name = "star";
    } else if (rating >= i - 0.5) {
      name = "star-half";
    }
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

/* -------------------------------------------------------------------------- */
/*                               MAIN COMPONENT                               */
/* -------------------------------------------------------------------------- */

export default function FriendsScreen() {
  type Screen = "main" | "list" | "add" | "friend";
  type Tab = "Photos" | "Today" | "Reviews";

  const { language, t, translateLiteral } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );

  const [screen, setScreen] = useState<Screen>("main");
  const [tab, setTab] = useState<Tab>("Photos");

  const [currentUser, setCurrentUser] = useState(auth.currentUser);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setCurrentUser(fbUser);
    });
    return unsub;
  }, []);

  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [allUsers, setAllUsers] = useState<UserDoc[]>([]);
  const [reviews, setReviews] = useState<ReviewDoc[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);

  const [selectedFriend, setSelectedFriend] = useState<UserDoc | null>(null);

  // screen fade
  const fade = useRef(new Animated.Value(1)).current;
  const switchScreen = (next: Screen) => {
    Animated.timing(fade, {
      toValue: 0,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      setScreen(next);
      Animated.timing(fade, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    });
  };

  /* --------------------------- Firestore listeners ------------------------- */

  useEffect(() => {
    if (!currentUser) return;

    // friends IDs
    const unsubFriends = listenToFriends(currentUser.uid, (ids) => {
      setFriendIds(Array.isArray(ids) ? ids : []);
    });

    // all users
    const usersQuery = fsQuery(collection(db, "users"));
    const unsubUsers = onSnapshot(usersQuery, (snapshot) => {
      const list: UserDoc[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as any;
        list.push({ uid: docSnap.id, ...data });
      });
      setAllUsers(list);
    });

    // reviews depuis /clubs/{clubId}/reviews/{reviewId}
    const reviewsQuery = fsQuery(collectionGroup(db, "reviews"));
    const unsubReviews = onSnapshot(
      reviewsQuery,
      (snapshot) => {
        const res: ReviewDoc[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as any;
          const clubId = docSnap.ref.parent?.parent?.id ?? "";
          const clubLabel =
            clubNameMap[clubId] ??
            data.clubName ??
            data.club ??
            clubId ??
            "";
          res.push({
            id: docSnap.id,
            authorId: data.authorId ?? data.userId ?? "",
            clubId,
            clubName: clubLabel,
            city: data.city ?? "",
            text: data.text ?? data.content ?? "",
            createdAt: data.createdAt,
          });
        });
        setReviews(res);
      },
      (error) => {
        console.warn("reviews snapshot error", error);
        setReviews([]);
      }
    );

    return () => {
      unsubFriends();
      unsubUsers();
      unsubReviews();
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid) {
      setFriendIds([]);
      setAllUsers([]);
      setReviews([]);
      setPosts([]);
    }
  }, [currentUser?.uid]);

  const usersMap = useMemo(() => {
    const m: Record<string, UserDoc> = {};
    allUsers.forEach((u) => {
      m[u.uid] = u;
    });
    return m;
  }, [allUsers]);

  const friendsUsers = useMemo(
    () => allUsers.filter((u) => friendIds.includes(u.uid)),
    [allUsers, friendIds]
  );

  // Posts feed (toi + amis)
  useEffect(() => {
    if (!currentUser) return;

    const safeFriendIds = Array.isArray(friendIds) ? friendIds : [];
    const authorIds = [currentUser.uid, ...safeFriendIds];

    if (authorIds.length === 0) {
      setPosts([]);
      return;
    }

    const unsub = listenToFeed(authorIds, (p) => {
      setPosts(p || []);
    });

    return unsub;
  }, [currentUser?.uid, friendIds]);

  /* ----------------------------- Feed transform ---------------------------- */

  const baseFeed = useMemo(() => {
    const arr = [...posts];

    arr.sort((a: any, b: any) => {
      const da = timestampToDate(a.createdAt).getTime();
      const db = timestampToDate(b.createdAt).getTime();
      return db - da;
    });

    return arr.map((p: any, index) => {
      const authorId =
        p.userId ?? p.authorId ?? p.uid ?? p.ownerId ?? currentUser?.uid ?? "";
      const user = usersMap[authorId];

      const friendName =
        user?.displayName ?? user?.name ?? user?.username ?? "Unknown";
      const username = user?.username ?? "";
      const avatar =
        user?.avatarUrl ?? user?.photoURL ?? user?.avatar ?? undefined;

      const createdAt = timestampToDate(p.createdAt);
      const caption = p.caption ?? "";
      const club =
        p.clubName ?? p.club ?? p.venueName ?? p.placeName ?? "Somewhere";

      let uri = "";
      if (Array.isArray(p.mediaUrls) && p.mediaUrls.length > 0) {
        uri = p.mediaUrls[0];
      } else {
        uri = p.imageUrl ?? p.photoUrl ?? p.mediaUrl ?? "";
      }

      const likes = p.likesCount ?? p.likes ?? 0;
      const comments = p.commentsCount ?? p.comments ?? 0;

      return {
        id: p.id ?? `post_${index}`,
        authorId,
        friend: friendName,
        username,
        club,
        avatar,
        uri,
        caption,
        likes,
        comments,
        time: createdAt,
      };
    });
  }, [posts, usersMap, currentUser?.uid]);
  const feedWithAds = useMemo(
    () => injectNativeAds(baseFeed, "friends-feed", [4, 5]),
    [baseFeed]
  );

  /* ------------------------ Reviews (friends + toi) ------------------------ */

  const friendReviews = useMemo(() => {
    if (!currentUser) return [];
    const allowed = new Set([currentUser.uid, ...friendIds]);
    return reviews
      .filter((r) => r.authorId && allowed.has(r.authorId))
      .sort(
        (a, b) =>
          timestampToDate(b.createdAt).getTime() -
          timestampToDate(a.createdAt).getTime()
      );
  }, [reviews, friendIds, currentUser?.uid]);

  /* --------------------------- Local feed UI state ------------------------- */

  const [feedState, setFeedState] = useState<
    Record<string, { liked: boolean; saved: boolean; likes: number }>
  >({});

  useEffect(() => {
    setFeedState((prev) => {
      const next = { ...prev };
      baseFeed.forEach((p) => {
        if (!next[p.id]) {
          next[p.id] = { liked: false, saved: false, likes: p.likes };
        }
      });
      return next;
    });
  }, [baseFeed]);

  const toggleLike = (id: string) =>
    setFeedState((m) => {
      const s = m[id];
      if (!s) return m;
      const liked = !s.liked;
      return {
        ...m,
        [id]: {
          ...s,
          liked,
          likes: liked ? s.likes + 1 : Math.max(0, s.likes - 1),
        },
      };
    });

  const toggleSave = (id: string) =>
    setFeedState((m) => {
      const s = m[id];
      if (!s) return m;
      return { ...m, [id]: { ...s, saved: !s.saved } };
    });

  const [refreshingFeed, setRefreshingFeed] = useState(false);
  const onRefreshFeed = () => {
    setRefreshingFeed(true);
    setTimeout(() => setRefreshingFeed(false), 600);
  };

  /* ------------------------------ TODAY (activity) ------------------------- */

  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [todayRefreshing, setTodayRefreshing] = useState(false);

  const [dateModalVisible, setDateModalVisible] = useState(false);
  const modalOpacity = useRef(new Animated.Value(0)).current;
  const modalScale = useRef(new Animated.Value(0.96)).current;

  const openDateModal = () => {
    setDateModalVisible(true);
    Animated.parallel([
      Animated.timing(modalOpacity, {
        toValue: 1,
        duration: 140,
        useNativeDriver: true,
        easing: Easing.out(Easing.quad),
      }),
      Animated.timing(modalScale, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
        easing: Easing.out(Easing.quad),
      }),
    ]).start();
  };
  const closeDateModal = () => {
    Animated.parallel([
      Animated.timing(modalOpacity, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
        easing: Easing.in(Easing.quad),
      }),
      Animated.timing(modalScale, {
        toValue: 0.96,
        duration: 120,
        useNativeDriver: true,
        easing: Easing.in(Easing.quad),
      }),
    ]).start(({ finished }) => {
      if (finished) setDateModalVisible(false);
    });
  };

  const changeDate = (dir: "prev" | "next") => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + (dir === "next" ? 1 : -1));
    setSelectedDate(d);
  };

  const todayActivities = useMemo(() => {
    const items: {
      id: string;
      kind: "photo" | "review";
      text: string;
      at: Date;
    }[] = [];

    baseFeed.forEach((p) => {
      const at = p.time;
      if (isSameDay(at, selectedDate)) {
        items.push({
          id: `a_post_${p.id}`,
          kind: "photo",
          text: fillTemplate(
            t("friends.activity.posted", "{{name}} posted at {{club}}"),
            { name: p.friend, club: p.club }
          ),
          at,
        });
      }
    });

    friendReviews.forEach((r, idx) => {
      const at = timestampToDate(r.createdAt);
      if (isSameDay(at, selectedDate)) {
        const author = usersMap[r.authorId];
        const name =
          author?.displayName ?? author?.name ?? author?.username ?? "Friend";
        const club = r.clubName ?? r.club ?? "a club";
        items.push({
          id: `a_rev_${r.id}_${idx}`,
          kind: "review",
          text: fillTemplate(
            t("friends.activity.review", "{{name}} wrote a review for {{club}}"),
            { name, club }
          ),
          at,
        });
      }
    });

    items.sort((a, b) => b.at.getTime() - a.at.getTime());
    return items;
  }, [baseFeed, friendReviews, selectedDate, t, usersMap]);

  const onRefreshToday = () => {
    setTodayRefreshing(true);
    setTimeout(() => setTodayRefreshing(false), 600);
  };

  /* ----------------------------- SEARCH ADD FRIEND ------------------------- */

  const [searchText, setSearchText] = useState("");

  const candidateUsers = useMemo(() => {
    if (!currentUser) return [];
    const q = searchText.trim().toLowerCase();

    return allUsers
      .filter((u) => u.uid !== currentUser.uid)
      .filter((u) => {
        if (!q) return true;
        const name = (u.displayName || u.name || "").toLowerCase();
        const username = (u.username || "").toLowerCase();
        return name.includes(q) || username.includes(q);
      })
      .sort((a, b) => {
        const na = a.displayName || a.name || a.username || a.uid;
        const nb = b.displayName || b.name || b.username || b.uid;
        return na.localeCompare(nb);
      });
  }, [allUsers, currentUser?.uid, searchText]);

  /* ------------------------------------------------------------------------ */
  /*                                   UI                                     */
  /* ------------------------------------------------------------------------ */

  const Header = () => (
    <View style={styles.header}>
      <Text style={styles.headerTitle}>{localize("FRIENDS")}</Text>
      <Pressable
        onPress={() => switchScreen("add")}
        hitSlop={10}
        style={styles.headerIcon}
      >
        <Ionicons name="person-add-outline" size={22} color={COLORS.text} />
      </Pressable>
    </View>
  );

  const SeeFriendsRow = () => (
    <Pressable onPress={() => switchScreen("list")} style={styles.seeFriendsRow}>
      <Ionicons name="people-outline" size={18} color={COLORS.text} />
      <Text style={styles.seeFriendsText}>{localize("See my friends")}</Text>
      <Ionicons name="chevron-forward" size={18} color={COLORS.textMute} />
    </Pressable>
  );

  const Tabs = () => (
    <View style={styles.tabsBar}>
      {(["Photos", "Today", "Reviews"] as const).map((key) => {
        const active = tab === key;
        const onPress = () => {
          if (key === "Today") {
            setTab("Today");
            openDateModal();
          } else {
            setTab(key);
            if (dateModalVisible) closeDateModal();
          }
        };
        return (
          <Pressable
            key={key}
            onPress={onPress}
            style={[
              styles.tabItem,
              active && { backgroundColor: COLORS.surface2 },
            ]}
          >
            <Text
              style={[
                styles.tabText,
                { color: active ? COLORS.text : COLORS.textDim },
              ]}
            >
              {localize(key)}
            </Text>
            {active ? (
              <View
                style={[styles.tabUnderline, { backgroundColor: COLORS.accent }]}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );

  /* -------------------------------- Photos -------------------------------- */

  const renderPost = ({ item }: { item: (typeof baseFeed)[number] }) => {
    const state = feedState[item.id] || {
      liked: false,
      saved: false,
      likes: item.likes,
    };
    const dt = item.time;
    const relative = formatRelative(dt, new Date(), language);
    const clock = formatHHmm(dt);

    return (
      <View style={styles.postCard}>
        <View style={styles.postHeader}>
          {item.avatar ? (
            <Image source={{ uri: item.avatar }} style={styles.postAvatar} />
          ) : (
            <View
              style={[
                styles.postAvatar,
                { alignItems: "center", justifyContent: "center" },
              ]}
            >
              <Ionicons
                name="person-circle-outline"
                size={30}
                color={COLORS.textDim}
              />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.postFriend}>{item.friend}</Text>
            <Text style={styles.postMeta}>
              {item.club} • {relative} • {clock}
            </Text>
          </View>
          <Pressable hitSlop={10}>
            <Ionicons
              name="ellipsis-horizontal"
              size={18}
              color={COLORS.text}
            />
          </Pressable>
        </View>

        {item.uri ? (
          <Image source={{ uri: item.uri }} style={styles.postImage} />
        ) : (
          <View style={styles.postImage} />
        )}

        <View style={styles.postActions}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Pressable onPress={() => toggleLike(item.id)} hitSlop={8}>
              <Ionicons
                name={state.liked ? "heart" : "heart-outline"}
                size={22}
                color={state.liked ? "#ef4444" : COLORS.text}
              />
            </Pressable>
            <Pressable onPress={() => {}} hitSlop={8}>
              <Ionicons
                name="chatbubble-outline"
                size={20}
                color={COLORS.text}
              />
            </Pressable>
            <Pressable onPress={() => {}} hitSlop={8}>
              <Ionicons
                name="paper-plane-outline"
                size={20}
                color={COLORS.text}
              />
            </Pressable>
          </View>
          <Pressable onPress={() => toggleSave(item.id)} hitSlop={8}>
            <Ionicons
              name={state.saved ? "bookmark" : "bookmark-outline"}
              size={20}
              color={COLORS.text}
            />
          </Pressable>
        </View>

        <Text style={styles.postLikes}>
          {fillTemplate(
            t("home.likes.label", "{{count}} like{{suffix}}"),
            {
              count: state.likes,
              suffix: state.likes > 1 ? "s" : "",
            }
          )}
        </Text>
        {item.caption ? (
          <Text style={styles.postCaption}>
            <Text style={styles.postCaptionName}>{item.friend} </Text>
            {item.caption}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderFeedItem = ({
    item,
  }: {
    item: (typeof baseFeed)[number] | NativeAdSlot;
  }) => {
    if (isNativeAdSlot(item)) {
      return (
        <View style={styles.nativeAdFeedCard}>
          <NativeAdCard slotId={item.slotId} />
        </View>
      );
    }
    return renderPost({
      item: item as (typeof baseFeed)[number],
    });
  };

  const PhotosTab = () => (
    <FlatList
      data={feedWithAds}
      keyExtractor={(it, index) =>
        isNativeAdSlot(it) ? it.id : it.id || `post_${index}`
      }
      renderItem={renderFeedItem}
      contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshingFeed}
          onRefresh={onRefreshFeed}
          tintColor={COLORS.textMute}
        />
      }
      removeClippedSubviews
      initialNumToRender={5}
      windowSize={7}
      maxToRenderPerBatch={6}
      updateCellsBatchingPeriod={60}
      ListEmptyComponent={
        <Text style={styles.emptyText}>
          {localize("No posts from your friends yet.")}
        </Text>
      }
    />
  );

  /* -------------------------------- Today --------------------------------- */

  const TodayTab = () => (
    <FlatList
      data={todayActivities}
      keyExtractor={(i) => i.id}
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 120,
      }}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={todayRefreshing}
          onRefresh={onRefreshToday}
          tintColor={COLORS.textMute}
        />
      }
      ListHeaderComponent={
        <View style={{ marginBottom: 6 }}>
          <Text style={styles.dateHeaderText}>
            {fmtDate(selectedDate, language)}
          </Text>
        </View>
      }
      renderItem={({ item }) => {
        const hhmm = formatHHmm(item.at);
        const rel = formatRelative(item.at, new Date(), language);
        const icon =
          item.kind === "photo" ? "image-outline" : "chatbubbles-outline";
        return (
          <View style={styles.activityRow}>
            <View style={styles.activityIcon}>
              <Ionicons name={icon as any} size={16} color={COLORS.textDim} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.activityText}>{item.text}</Text>
              <Text style={styles.activityMeta}>
                {rel} • {hhmm}
              </Text>
            </View>
          </View>
        );
      }}
      ListEmptyComponent={
        <Text style={[styles.emptyText, { paddingTop: 8 }]}>
          {localize("No friend activity for this date.")}
        </Text>
      }
    />
  );

  /* ------------------------------- Reviews -------------------------------- */

  const ReviewsTab = () => (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
      showsVerticalScrollIndicator={false}
    >
      {friendReviews.map((r) => {
        const dt = timestampToDate(r.createdAt);
        const author = usersMap[r.authorId];
        const name =
          author?.displayName ?? author?.name ?? author?.username ?? "Friend";
        const club = r.clubName ?? r.club ?? "Club";
        const city = r.city ?? author?.city ?? "";
        return (
          <View key={r.id} style={styles.reviewRow}>
            <Text style={styles.reviewTitle}>
              {name} at {club}
            </Text>
            <Text style={styles.reviewMeta}>
              {city ? `${city} • ` : ""}
              {fmtDate(dt, language)} • {formatHHmm(dt)}
            </Text>
            {r.text ? <Text style={styles.reviewText}>{r.text}</Text> : null}
          </View>
        );
      })}
      {friendReviews.length === 0 && (
        <Text style={styles.emptyText}>
          {localize("Your friends haven’t written any reviews yet.")}
        </Text>
      )}
    </ScrollView>
  );

  /* ----------------------------- Friends (List) ---------------------------- */

  const FriendsListScreen = () => (
    <>
      <View style={styles.header}>
        <Pressable onPress={() => switchScreen("main")} style={styles.iconPad}>
          <Ionicons name="chevron-down" size={26} color={COLORS.text} />
        </Pressable>
        <Text style={styles.title}>{localize("My Friends")}</Text>
        <View style={styles.iconPad} />
      </View>

      <Animated.View style={{ flex: 1, opacity: fade }}>
        <FlatList
          data={friendsUsers}
          keyExtractor={(i) => i.uid}
          contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
          renderItem={({ item }) => {
            const avatar =
              item.avatarUrl ?? item.photoURL ?? item.avatar ?? undefined;
            const displayName =
              item.displayName ?? item.name ?? item.username ?? "Unknown";
            return (
              <View style={styles.row}>
                {avatar ? (
                  <Image source={{ uri: avatar }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Ionicons
                      name="person-circle"
                      size={42}
                      color={COLORS.textDim}
                    />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.display}>{displayName}</Text>
                  <Text style={styles.meta}>
                    {item.username ? `@${item.username}` : ""}{" "}
                    {item.city ? `• ${item.city}` : ""}
                  </Text>
                </View>
                <Pressable
                  style={styles.viewBtn}
                  onPress={() => {
                    setSelectedFriend(item);
                    switchScreen("friend");
                  }}
                >
                  <Text style={styles.viewBtnText}>{localize("View")}</Text>
                </Pressable>
              </View>
            );
          }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {localize("You don’t have any friends yet.")}
            </Text>
          }
        />
      </Animated.View>
    </>
  );

  /* ---------------------- Friend Profile + Clubs screen -------------------- */

  const FriendProfileScreen = () => {
    if (!selectedFriend) return null;

    type FriendSort = "friend" | "global";
    const [sortBy, setSortBy] = useState<FriendSort>("friend");

    const clubs = FRIEND_CLUBS[selectedFriend.username || ""] ?? [];
    const sorted = useMemo(() => {
      const arr = [...clubs];
      if (sortBy === "friend") {
        return arr.sort((a, b) => b.friendRating - a.friendRating);
      }
      return arr.sort((a, b) => b.globalRating - a.globalRating);
    }, [clubs, sortBy]);

    const avatar =
      selectedFriend.avatarUrl ??
      selectedFriend.photoURL ??
      selectedFriend.avatar;
    const displayName =
      selectedFriend.displayName ??
      selectedFriend.name ??
      selectedFriend.username ??
      "Friend";

    return (
      <Animated.View style={{ flex: 1, opacity: fade }}>
        <View style={styles.header}>
          <Pressable
            onPress={() => switchScreen("list")}
            style={styles.iconPad}
          >
            <Ionicons name="chevron-down" size={26} color={COLORS.text} />
          </Pressable>
          <Text style={styles.title}>{displayName}</Text>
          <View style={styles.iconPad} />
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 120 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 16,
              paddingTop: 6,
            }}
          >
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatarLg} />
            ) : (
              <View style={styles.avatarLg}>
                <Ionicons
                  name="person-circle"
                  size={56}
                  color={COLORS.textDim}
                />
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.friendName}>{displayName}</Text>
              {selectedFriend.username ? (
                <Text style={styles.friendHandle}>
                  @{selectedFriend.username}
                </Text>
              ) : null}
              {selectedFriend.city ? (
                <View style={styles.friendLocRow}>
                  <Ionicons
                    name="location-outline"
                    size={16}
                    color={COLORS.textMute}
                  />
                  <Text style={{ color: COLORS.textMute }}>
                    {selectedFriend.city}
                  </Text>
                </View>
              ) : null}
              {selectedFriend.bio ? (
                <Text style={styles.friendBio}>{selectedFriend.bio}</Text>
              ) : null}
            </View>
          </View>

          <View style={{ marginTop: 18, paddingHorizontal: 16 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginBottom: 8,
              }}
            >
              <Text style={styles.sectionTitle}>{localize("Clubs")}</Text>
              <View style={{ flex: 1 }} />
              <View
                style={{
                  flexDirection: "row",
                  borderRadius: 999,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: COLORS.line,
                  overflow: "hidden",
                }}
              >
                <Pressable
                  onPress={() => setSortBy("friend")}
                  style={[
                    styles.sortChip,
                    sortBy === "friend" && {
                      backgroundColor: COLORS.surface2,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.sortChipText,
                      {
                        color:
                          sortBy === "friend"
                            ? COLORS.text
                            : COLORS.textDim,
                      },
                    ]}
                  >
                    {localize("Friend rating")}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setSortBy("global")}
                  style={[
                    styles.sortChip,
                    sortBy === "global" && {
                      backgroundColor: COLORS.surface2,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.sortChipText,
                      {
                        color:
                          sortBy === "global"
                            ? COLORS.text
                            : COLORS.textDim,
                      },
                    ]}
                  >
                    {localize("Global rating")}
                  </Text>
                </Pressable>
              </View>
            </View>

            {sorted.map((c) => (
              <View key={c.id} style={styles.clubCard}>
                <Image source={{ uri: c.image }} style={styles.clubImage} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.clubName}>{c.club}</Text>
                  <Text style={styles.clubCity}>{c.city}</Text>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      marginTop: 6,
                    }}
                  >
                    <Text style={styles.clubLabel}>Friend</Text>
                    <StarRating rating={c.friendRating} size={14} />
                  </View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      marginTop: 4,
                    }}
                  >
                    <Text style={styles.clubLabel}>Global</Text>
                    <StarRating rating={c.globalRating} size={13} />
                  </View>
                </View>
              </View>
            ))}

            {sorted.length === 0 && (
              <Text style={styles.emptyText}>
                {localize("This friend hasn’t rated any clubs yet.")}
              </Text>
            )}
          </View>
        </ScrollView>
      </Animated.View>
    );
  };

  /* ---------------------- Row pour Add Friends (V2 Snap) ------------------- */

  const AddFriendRow = ({ user }: { user: UserDoc }) => {
    const [status, setStatus] = useState<FriendshipStatus>("none");

    useEffect(() => {
      const unsub = listenToFriendshipStatus(user.uid, setStatus);
      return unsub;
    }, [user.uid]);

    const onPress = async () => {
      try {
        if (status === "none") {
          await sendFriendRequest(user.uid);
        } else if (status === "pending_incoming") {
          await acceptFriendRequest(user.uid);
        } else if (status === "pending_outgoing") {
          await cancelFriendRequest(user.uid);
        } else if (status === "friends") {
          // plus tard: ouvrir un menu "remove friend"
        }
      } catch (e) {
        console.warn(e);
      }
    };

    const label =
      status === "none"
        ? "Add"
        : status === "pending_outgoing"
        ? "Requested"
        : status === "pending_incoming"
        ? "Accept"
        : status === "friends"
        ? "Friends"
        : "Blocked";
    const localizedLabel = localize(label);

    const isMuted = status === "friends" || status === "blocked";

    const avatar =
      user.avatarUrl ?? user.photoURL ?? user.avatar ?? undefined;
    const displayName =
      user.displayName ?? user.name ?? user.username ?? "Unknown";

    return (
      <View style={styles.row}>
        {avatar ? (
          <Image source={{ uri: avatar }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarPlaceholder}>
            <Ionicons
              name="person-circle"
              size={42}
              color={COLORS.textDim}
            />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.display}>{displayName}</Text>
          <Text style={styles.meta}>
            {user.username ? `@${user.username}` : ""}{" "}
            {user.city ? `• ${user.city}` : ""}
          </Text>
        </View>
        <Pressable
          style={[
            styles.addBtn,
            isMuted && { backgroundColor: COLORS.surface },
          ]}
          onPress={onPress}
        >
          {status === "none" && (
            <Ionicons
              name="person-add-outline"
              size={16}
              color={COLORS.text}
            />
          )}
          {status === "pending_outgoing" && (
            <Ionicons name="time-outline" size={16} color={COLORS.text} />
          )}
          {status === "pending_incoming" && (
            <Ionicons
              name="checkmark-circle-outline"
              size={16}
              color={COLORS.text}
            />
          )}
          {status === "friends" && (
            <Ionicons name="checkmark" size={16} color={COLORS.green} />
          )}
          <Text style={styles.addText}>{localizedLabel}</Text>
        </Pressable>
      </View>
    );
  };

  /* ---------------------------- Add Friends screen ------------------------- */

  const AddFriendsScreen = () => (
    <>
      <View style={styles.header}>
        <Pressable onPress={() => switchScreen("main")} style={styles.iconPad}>
          <Ionicons name="chevron-down" size={26} color={COLORS.text} />
        </Pressable>
        <Text style={styles.title}>{localize("Add Friends")}</Text>
        <View style={styles.iconPad} />
      </View>

      <Animated.View style={{ flex: 1, opacity: fade }}>
        <View style={styles.searchRow}>
          <Ionicons name="search-outline" size={18} color={COLORS.textDim} />
          <TextInput
            placeholder={localize("Search contacts")}
            placeholderTextColor={COLORS.textMute}
            value={searchText}
            onChangeText={setSearchText}
            style={styles.searchInput}
          />
        </View>

        <FlatList
          data={candidateUsers}
          keyExtractor={(i) => i.uid}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
          renderItem={({ item }) => <AddFriendRow user={item} />}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {localize("No users to add right now.")}
            </Text>
          }
        />
      </Animated.View>
    </>
  );

  /* -------------------------------- RENDER -------------------------------- */

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: COLORS.bg }]}>
      {screen === "main" && (
        <Animated.View style={{ flex: 1, opacity: fade }}>
          <Header />
          <SeeFriendsRow />
          <Tabs />

          {tab === "Photos" && <PhotosTab />}
          {tab === "Today" && <TodayTab />}
          {tab === "Reviews" && <ReviewsTab />}

          <Modal
            transparent
            visible={dateModalVisible}
            animationType="none"
            onRequestClose={closeDateModal}
          >
            <Animated.View
              style={[styles.modalBackdrop, { opacity: modalOpacity }]}
            >
              <Animated.View
                style={[
                  styles.dateModalCard,
                  { transform: [{ scale: modalScale }] },
                ]}
              >
                <Text style={styles.modalTitle}>
                  {localize("Select a day")}
                </Text>
                <Text style={styles.modalDateText}>
                  {fmtDate(selectedDate, language)}
                </Text>

                <View style={styles.modalDateRow}>
                  <Pressable
                    style={styles.modalBtn}
                    onPress={() => changeDate("prev")}
                  >
                    <Ionicons
                      name="chevron-back"
                      size={18}
                      color={COLORS.text}
                    />
                    <Text style={styles.modalBtnText}>
                      {localize("Previous")}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={styles.modalBtn}
                    onPress={() => changeDate("next")}
                  >
                    <Text style={styles.modalBtnText}>{localize("Next")}</Text>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color={COLORS.text}
                    />
                  </Pressable>
                </View>

                <Pressable
                  style={styles.modalClose}
                  onPress={closeDateModal}
                >
                  <Text style={styles.modalCloseText}>
                    {localize("Done")}
                  </Text>
                </Pressable>
              </Animated.View>
            </Animated.View>
          </Modal>
        </Animated.View>
      )}

      {screen === "list" && <FriendsListScreen />}
      {screen === "add" && <AddFriendsScreen />}
      {screen === "friend" && selectedFriend && <FriendProfileScreen />}
    </SafeAreaView>
  );
}

/* -------------------------------------------------------------------------- */
/*                                   STYLES                                   */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  root: { flex: 1 },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "android" ? 12 : 0,
    paddingBottom: 8,
  },
  headerTitle: {
    flex: 1,
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "900",
  },
  headerIcon: { padding: 8 },

  seeFriendsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
  },
  seeFriendsText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 15,
  },

  tabsBar: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
  },
  tabItem: { flex: 1, alignItems: "center", paddingVertical: 10 },
  tabText: { fontWeight: "800", fontSize: 14 },
  tabUnderline: { marginTop: 6, width: 36, height: 3, borderRadius: 3 },

  postCard: {
    marginBottom: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
    paddingBottom: 12,
  },
  nativeAdFeedCard: {
    marginBottom: 18,
  },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 8,
  },
  postAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surface2,
  },
  postFriend: { color: COLORS.text, fontWeight: "800", fontSize: 13 },
  postMeta: { color: COLORS.textMute, fontSize: 11 },
  postImage: {
    width: "100%",
    height: 360,
    borderRadius: 10,
    backgroundColor: COLORS.surface2,
  },
  postActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },
  postLikes: {
    color: COLORS.text,
    fontWeight: "800",
    marginTop: 6,
    fontSize: 12,
  },
  postCaption: {
    color: COLORS.text,
    marginTop: 4,
    lineHeight: 18,
    fontSize: 13,
  },
  postCaptionName: { fontWeight: "800", color: COLORS.text },

  dateHeaderText: {
    color: COLORS.textDim,
    fontWeight: "700",
    fontSize: 12,
  },
  activityRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
    gap: 12,
  },
  activityIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.surface2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
  },
  activityText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 13,
  },
  activityMeta: { color: COLORS.textMute, fontSize: 11, marginTop: 2 },
  emptyText: {
    color: COLORS.textMute,
    marginTop: 14,
    textAlign: "center",
    fontSize: 12,
  },

  reviewRow: { marginBottom: 16 },
  reviewTitle: { color: COLORS.text, fontWeight: "800", fontSize: 14 },
  reviewMeta: { color: COLORS.textMute, fontSize: 12, marginTop: 2 },
  reviewText: {
    color: COLORS.textDim,
    marginTop: 6,
    lineHeight: 18,
    fontSize: 13,
  },

  iconPad: { width: 46, alignItems: "center" },
  title: {
    flex: 1,
    color: COLORS.text,
    textAlign: "center",
    fontSize: 17,
    fontWeight: "800",
  },

  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
    gap: 8,
  },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 13 },

  row: { flexDirection: "row", alignItems: "center", marginBottom: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    marginRight: 12,
    backgroundColor: COLORS.surface2,
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.surface2,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  display: { color: COLORS.text, fontWeight: "800", fontSize: 14 },
  meta: { color: COLORS.textMute, fontSize: 12 },

  viewBtn: {
    backgroundColor: COLORS.surface2,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  viewBtnText: { color: COLORS.text, fontWeight: "800", fontSize: 13 },

  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: COLORS.surface2,
  },
  addText: { color: COLORS.text, fontWeight: "800", fontSize: 13 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "#0009",
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
  },
  dateModalCard: {
    width: "100%",
    borderRadius: 16,
    backgroundColor: COLORS.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
    padding: 16,
  },
  modalTitle: {
    color: COLORS.text,
    fontWeight: "900",
    fontSize: 16,
    textAlign: "center",
  },
  modalDateText: {
    color: COLORS.textDim,
    textAlign: "center",
    marginTop: 6,
    marginBottom: 12,
    fontSize: 13,
    fontWeight: "700",
  },
  modalDateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  modalBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    backgroundColor: COLORS.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  modalBtnText: { color: COLORS.text, fontWeight: "800", fontSize: 13 },
  modalClose: {
    marginTop: 12,
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.accent,
  },
  modalCloseText: { color: "#fff", fontWeight: "900", fontSize: 14 },

  avatarLg: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: COLORS.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  friendName: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 18,
  },
  friendHandle: { color: COLORS.textMute, marginTop: 2, fontSize: 13 },
  friendLocRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
    gap: 6,
  },
  friendBio: {
    color: COLORS.textDim,
    marginTop: 6,
    lineHeight: 19,
    fontSize: 13,
  },

  sectionTitle: { color: COLORS.text, fontWeight: "800", fontSize: 17 },
  sortChip: { paddingHorizontal: 10, paddingVertical: 6 },
  sortChipText: { fontSize: 12, fontWeight: "700" },

  clubCard: {
    flexDirection: "row",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.line,
  },
  clubImage: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: COLORS.surface2,
  },
  clubName: { color: COLORS.text, fontWeight: "700", fontSize: 14 },
  clubCity: { color: COLORS.textMute, marginTop: 2, fontSize: 12 },
  clubLabel: {
    color: COLORS.textMute,
    fontSize: 11,
    marginRight: 6,
    width: 52,
  },
});
