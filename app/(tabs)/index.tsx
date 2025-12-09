// app/(tabs)/index.tsx
// ---------------------------------------------------------
// NIGHTADVISOR — HOME FEED (FULL CLEAN VERSION 2025, NO AUTH)
// ---------------------------------------------------------

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  Alert,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import { Ionicons } from "@expo/vector-icons";
import { ResizeMode, Video } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";

// FEED + ACTIONS
import { getFollowingIds } from "../../firebase/follow";
import { Post, createPost, listenToFeed } from "../../firebase/posts";

// COMMENTS
import {
  Comment,
  addCommentToPost,
  listenToComments,
} from "../../firebase/comments";

// LIKES
import { listenToLikes, setPostLike } from "../../firebase/likes";

// STORAGE
import { uploadPostMedia } from "../../firebase/storage";
import { BannerAd } from "../../components/ads/BannerAd";
import { NativeAdCard } from "../../components/ads/NativeAdCard";
import { useLanguage } from "../context/LanguageProvider";
import {
  NativeAdSlot,
  injectNativeAds,
  isNativeAdSlot,
} from "../utils/nativeAds";

/* ============================================================================
   HELPERS
============================================================================ */

function isVideoUrl(url?: string | null) {
  if (!url) return false;
  return /\.(mp4|mov|m4v|webm)$/i.test(url);
}

const fillTemplate = (
  template: string,
  replacements: Record<string, string | number>
) =>
  Object.entries(replacements).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );

function formatTimeAgo(
  createdAt: any,
  t: (key: string, fallback?: string) => string
) {
  if (!createdAt) return null;

  const date =
    createdAt?.toDate?.() ??
    (createdAt?.seconds ? new Date(createdAt.seconds * 1000) : null);

  if (!date) return null;

  const diff = Date.now() - date.getTime();
  const minutes = Math.floor(diff / 60000);

  if (minutes < 1) return t("home.time.justNow", "Just now");
  if (minutes < 60)
    return fillTemplate(
      t("home.time.minutes", "{{count}} min ago"),
      { count: minutes }
    );

  const hours = Math.floor(minutes / 60);
  if (hours < 24)
    return fillTemplate(t("home.time.hours", "{{count}} h ago"), {
      count: hours,
    });

  const days = Math.floor(hours / 24);
  return fillTemplate(t("home.time.days", "{{count}} d ago"), {
    count: days,
  });
}

const formatLikesLabel = (
  count: number,
  t: (key: string, fallback?: string) => string
) =>
  fillTemplate(t("home.likes.label", "{{count}} like{{suffix}}"), {
    count,
    suffix: count > 1 ? "s" : "",
  });

const formatCommentsLabel = (
  count: number,
  t: (key: string, fallback?: string) => string
) =>
  fillTemplate(t("home.comments.view", "View {{count}} comment{{suffix}}"), {
    count,
    suffix: count > 1 ? "s" : "",
  });

/* ============================================================================
   MAIN HOME SCREEN (NO AUTH PROVIDER)
============================================================================ */

export default function HomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (evt, gestureState) =>
          gestureState.numberActiveTouches === 1 &&
          evt.nativeEvent.pageX > width - 40,
        onMoveShouldSetPanResponder: (evt, gestureState) =>
          gestureState.numberActiveTouches === 1 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) &&
          Math.abs(gestureState.dx) > 10,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -110 && Math.abs(gesture.dy) < 80) {
            router.push("/chat");
          }
        },
      }),
    [router, width]
  );
  const { t, translateLiteral } = useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );

  // 🔒 Auth désactivée → user fake local (temporaire)
  const user = { uid: "anonymous_user", displayName: localize("User") };
  const uid = user.uid;

  /* ------------------------------ FEED ---------------------------- */
  const [followingIds, setFollowingIds] = useState<string[] | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const postsWithAds = useMemo(
    () => injectNativeAds(posts, "home-feed", [4, 5]),
    [posts]
  );

  /* ------------------------------ REFRESH -------------------------- */
  const [refreshing, setRefreshing] = useState(false);

  /* --------------------------- POST COMPOSER ---------------------- */
  const [composerVisible, setComposerVisible] = useState(false);
  const [selectedMediaUri, setSelectedMediaUri] = useState<string | null>(null);
  const [selectedMediaIsVideo, setSelectedMediaIsVideo] = useState(false);
  const [selectedMediaBase64, setSelectedMediaBase64] = useState<string | null>(
    null
  );
  const [clubName, setClubName] = useState("");
  const [caption, setCaption] = useState("");
  const [isPublishing, setIsPublishing] = useState(false);

  /* ------------------------- VIDEO AUTOPLAY ----------------------- */
  const [visiblePostIds, setVisiblePostIds] = useState<string[]>([]);
  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{ item: Post | NativeAdSlot }>;
    }) => {
      const visibleIds = viewableItems
        .map((v) => v.item)
        .filter((item): item is Post => !isNativeAdSlot(item))
        .map((post) => post.id);
      setVisiblePostIds(visibleIds);
    }
  ).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 60,
  }).current;

  const renderFeedItem = ({
    item,
  }: {
    item: Post | NativeAdSlot;
  }) => {
    if (isNativeAdSlot(item)) {
      return (
        <View style={styles.nativeAdFeedItem}>
          <NativeAdCard slotId={item.slotId} />
        </View>
      );
    }

    return (
      <PostCard
        post={item}
        isVisible={visiblePostIds.includes(item.id)}
        t={t}
        localize={localize}
      />
    );
  };

  /* ============================================================================
     LOAD FOLLOWING
  ============================================================================ */

  const loadFollowing = useCallback(async () => {
    if (!uid) return;

    try {
      const ids = await getFollowingIds(uid);
      setFollowingIds([uid, ...ids]);
    } catch {
      setFollowingIds([uid]); // fallback : seulement toi
    }
  }, [uid]);

  useEffect(() => {
    loadFollowing();
  }, [loadFollowing]);

  /* ============================================================================
     LISTEN TO FEED
  ============================================================================ */

  useEffect(() => {
    if (!followingIds) return;

    const unsub = listenToFeed(
      followingIds,
      (nextPosts) => {
        setPosts(nextPosts);
        setLoadingPosts(false);
      },
      () => setLoadingPosts(false)
    );

    return unsub;
  }, [followingIds]);

  /* ============================================================================
     REFRESH
  ============================================================================ */

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadFollowing();
    setRefreshing(false);
  };

  /* ============================================================================
     CREATE POST
  ============================================================================ */

  async function handlePressCreate() {
    try {
      const { status } =
        await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          localize("NightAdvisor"),
          localize("Enable access to your photos")
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        quality: 0.85,
        base64: true,
      });

      if (!result || result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      if (!asset?.uri) return;

      setSelectedMediaUri(asset.uri);
      setSelectedMediaIsVideo(asset.type === "video");
      setSelectedMediaBase64(asset.base64 ?? null);
      setComposerVisible(true);
    } catch (e) {
      console.log("ImagePicker error:", e);
      Alert.alert(
        localize("NightAdvisor"),
        localize("Unable to open gallery.")
      );
    }
  }

  function resetComposer() {
    setSelectedMediaUri(null);
    setSelectedMediaIsVideo(false);
    setSelectedMediaBase64(null);
    setCaption("");
    setClubName("");
    setComposerVisible(false);
    setIsPublishing(false);
  }

  async function handlePublish() {
    if (!selectedMediaUri) {
      Alert.alert(localize("NightAdvisor"), localize("Select a media file."));
      return;
    }
    if (!clubName.trim()) {
      Alert.alert(localize("NightAdvisor"), localize("Enter club name."));
      return;
    }

    setIsPublishing(true);

    try {
      const url = await uploadPostMedia(user.uid, {
        uri: selectedMediaUri,
        base64: selectedMediaBase64 ?? undefined,
      });

      await createPost({
        userId: user.uid,
        userName: user.displayName ?? localize("User"),
        caption: caption.trim(),
        clubName: clubName.trim(),
        mediaUrl: url,
      });
    } catch (e) {
      // 🧯 on log mais on NE montre PLUS d'alert
      console.log("Publish error (ignored for now):", e);
    } finally {
      setIsPublishing(false);
      resetComposer(); // on ferme le modal quoi qu'il arrive
    }
  }

  /* ============================================================================
     RENDER — HOME UI
  ============================================================================ */

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View {...panResponder.panHandlers} style={StyleSheet.absoluteFill} />
      </View>
      {/* HEADER */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{localize("Home")}</Text>

        <View style={styles.headerRight}>
          <Pressable onPress={handlePressCreate}>
            <Ionicons name="add-circle-outline" size={28} color="#111" />
          </Pressable>

          {/* 🔙 Chat remis */}
          <Pressable onPress={() => router.push("/chat")}>
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={26}
              color="#111"
            />
          </Pressable>
        </View>
      </View>

      {/* FEED */}
      <FlatList
        data={postsWithAds}
        keyExtractor={(item) => (isNativeAdSlot(item) ? item.id : item.id)}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={<BannerAd style={styles.bannerWrapper} />}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        ListEmptyComponent={
          !loadingPosts && posts.length === 0 ? (
            <Text style={styles.emptyText}>{localize("No posts yet…")}</Text>
          ) : null
        }
        renderItem={renderFeedItem}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
      />

      {/* COMPOSER MODAL */}
      {composerVisible && (
        <ComposerModal
          selectedMediaUri={selectedMediaUri}
          selectedMediaIsVideo={selectedMediaIsVideo}
          caption={caption}
          setCaption={setCaption}
          clubName={clubName}
          setClubName={setClubName}
          isPublishing={isPublishing}
          onClose={resetComposer}
          onPublish={handlePublish}
          localize={localize}
        />
      )}
    </SafeAreaView>
  );
}

/* ============================================================================
   COMPOSER MODAL
============================================================================ */

type ComposerProps = {
  selectedMediaUri: string | null;
  selectedMediaIsVideo: boolean;
  caption: string;
  setCaption: (v: string) => void;
  clubName: string;
  setClubName: (v: string) => void;
  isPublishing: boolean;
  onClose: () => void;
  onPublish: () => void;
  localize: (value: string) => string;
};

function ComposerModal({
  selectedMediaUri,
  selectedMediaIsVideo,
  caption,
  setCaption,
  clubName,
  setClubName,
  isPublishing,
  onClose,
  onPublish,
  localize,
}: ComposerProps) {
  if (!selectedMediaUri) return null;

  return (
    <View style={styles.composerContainer}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {/* TOP BAR */}
        <View style={styles.composerTopBar}>
          <Pressable onPress={onClose}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>

          <Text style={styles.composerTopTitle}>{localize("New Post")}</Text>

          <Pressable disabled={isPublishing} onPress={onPublish}>
            <Text style={styles.composerTopPublish}>
              {isPublishing ? "..." : localize("Publish")}
            </Text>
          </Pressable>
        </View>

        {/* BODY */}
        <ScrollView
          style={styles.composerScroll}
          contentContainerStyle={styles.composerScrollContent}
        >
          {/* MEDIA */}
          <View style={styles.mediaPreviewBox}>
            {selectedMediaIsVideo ? (
              <Video
                source={{ uri: selectedMediaUri }}
                style={styles.mediaPreview}
                resizeMode={ResizeMode.COVER}
                isLooping
                shouldPlay
                isMuted
              />
            ) : (
              <Image
                source={{ uri: selectedMediaUri }}
                style={styles.mediaPreview}
              />
            )}
          </View>

          {/* INPUTS */}
          <View style={{ gap: 14 }}>
            <TextInput
              style={styles.captionInputBetter}
              placeholder={localize("Write a caption…")}
              placeholderTextColor="#888"
              multiline
              value={caption}
              onChangeText={setCaption}
            />

            <View style={styles.inputRow}>
              <Ionicons name="location-outline" size={18} color="#aaa" />
              <TextInput
                style={styles.inputText}
                placeholder={localize("Club name")}
                placeholderTextColor="#888"
                value={clubName}
                onChangeText={setClubName}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ============================================================================
   POST CARD
============================================================================ */

function PostCard({
  post,
  isVisible,
  t,
  localize,
}: {
  post: Post;
  isVisible: boolean;
  t: (key: string, fallback?: string) => string;
  localize: (value: string) => string;
}) {
  const currentUser = { uid: "anonymous_user" }; // plus d'auth, user fake

  const [liked, setLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [showComments, setShowComments] = useState(false);
  const [saved, setSaved] = useState(false);
  const [following, setFollowing] = useState(false);

  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState("");

  const [showMenu, setShowMenu] = useState(false);
  const lastTap = useRef<number | null>(null);
  const heartAnim = useRef(new Animated.Value(0)).current;

  /* ------------------------------ LISTENERS ------------------------------ */
  useEffect(() => {
    const unsubLikes = listenToLikes(
      post.id,
      currentUser?.uid ?? null,
      (info) => {
        setLiked(info.likedByMe);
        setLikesCount(info.count);
      }
    );

    const unsubComments = listenToComments(post.id, (c) => setComments(c));

    return () => {
      unsubLikes();
      unsubComments();
    };
  }, [post.id, currentUser?.uid]);

  /* ------------------------------ ACTIONS ------------------------------ */

  async function sendLike(val: boolean) {
    setLiked(val);
    try {
      await setPostLike(post.id, currentUser.uid, val);
    } catch (e) {
      console.log("like error:", e);
    }
  }

  function handleMediaPress() {
    const now = Date.now();
    if (lastTap.current && now - lastTap.current < 250) {
      if (!liked) sendLike(true);
      heartAnim.setValue(0);
      Animated.timing(heartAnim, {
        toValue: 1,
        duration: 450,
        useNativeDriver: true,
      }).start();
    }
    lastTap.current = now;
  }

  async function handleAddComment() {
    const txt = newComment.trim();
    if (!txt) return;

    try {
      await addCommentToPost({
        postId: post.id,
        userId: currentUser.uid,
        userName: localize("User"),
        text: txt,
      });
      setNewComment("");
    } catch (e) {
      console.log("comment error:", e);
    }
  }

  const timeLabel = formatTimeAgo(post.createdAt, t);
  const video = isVideoUrl(post.mediaUrl);
  const likesLabel =
    likesCount > 0 ? formatLikesLabel(likesCount, t) : null;

  /* ------------------------------ RENDER ------------------------------ */

  return (
    <View style={styles.postCard}>
      {/* HEADER */}
      <View style={styles.postHeaderRow}>
        <View style={styles.postHeaderLeft}>
          <View style={styles.postAvatar} />
          <View>
            <Text style={styles.postUserName}>{post.userName}</Text>
            <Text style={styles.postClubName}>{post.clubName}</Text>
          </View>
        </View>

        <View style={styles.postHeaderRight}>
          {!following ? (
            <Pressable
              style={styles.followButton}
              onPress={() => setFollowing(true)}
            >
              <Text style={styles.followButtonText}>{localize("Follow")}</Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.followingButton}
              onPress={() => setFollowing(false)}
            >
              <Text style={styles.followingButtonText}>
                {localize("Following")}
              </Text>
            </Pressable>
          )}

          <Pressable onPress={() => setShowMenu(true)}>
            <Ionicons name="ellipsis-horizontal" size={20} color="#111" />
          </Pressable>
        </View>
      </View>

      {/* MEDIA */}
      <Pressable onPress={handleMediaPress} style={styles.postMediaWrapper}>
        {video ? (
          <Video
            source={{ uri: post.mediaUrl }}
            resizeMode={ResizeMode.COVER}
            style={styles.postMedia}
            shouldPlay={isVisible}
            isLooping
            isMuted
          />
        ) : (
          <Image
            source={{ uri: post.mediaUrl }}
            style={styles.postMedia}
          />
        )}

        {/* DOUBLE TAP HEART */}
        <View style={styles.bigHeartContainer}>
          <Animated.View
            style={[
              styles.bigHeart,
              {
                opacity: heartAnim.interpolate({
                  inputRange: [0, 0.3, 1],
                  outputRange: [0, 1, 0],
                }),
                transform: [
                  {
                    scale: heartAnim.interpolate({
                      inputRange: [0, 0.3, 1],
                      outputRange: [0.5, 1.1, 1.4],
                    }),
                  },
                ],
              },
            ]}
          >
            <Ionicons name="heart" size={90} color="#fff" />
          </Animated.View>
        </View>
      </Pressable>

      {/* ACTIONS */}
      <View style={styles.postActionsRow}>
        <View style={styles.postActionsLeft}>
          <Pressable onPress={() => sendLike(!liked)}>
            <Ionicons
              name={liked ? "heart" : "heart-outline"}
              size={26}
              color={liked ? "#e63946" : "#111"}
            />
          </Pressable>

          <Pressable onPress={() => setShowComments(true)}>
            <Ionicons name="chatbubble-outline" size={26} color="#111" />
          </Pressable>

          <Pressable
            onPress={() =>
              Share.share({
                message: post.caption ?? "",
                url: post.mediaUrl,
              })
            }
          >
            <Ionicons name="arrow-redo-outline" size={26} color="#111" />
          </Pressable>
        </View>

        <Pressable onPress={() => setSaved((v) => !v)}>
          <Ionicons
            name={saved ? "bookmark" : "bookmark-outline"}
            size={26}
            color="#111"
          />
        </Pressable>
      </View>

      {/* CAPTION + TIME */}
      {(likesCount > 0 || post.caption) && (
        <View style={{ paddingHorizontal: 12, marginTop: 4 }}>
          {likesLabel ? (
            <Text style={styles.likesCount}>{likesLabel}</Text>
          ) : null}

          {post.caption && (
            <Text style={styles.postCaption}>
              <Text style={styles.postCaptionUser}>{post.userName}</Text>{" "}
              {post.caption}
            </Text>
          )}

          {timeLabel && <Text style={styles.postTime}>{timeLabel}</Text>}
        </View>
      )}

      {/* VIEW COMMENTS */}
      {comments.length > 0 && (
        <Pressable onPress={() => setShowComments(true)}>
          <Text style={styles.postViewComments}>
            {formatCommentsLabel(comments.length, t)}
          </Text>
        </Pressable>
      )}

      {/* COMMENTS MODAL */}
      <Modal
        visible={showComments}
        animationType="slide"
        transparent
        onRequestClose={() => setShowComments(false)}
      >
        <View style={styles.modalOverlay}>
          <KeyboardAvoidingView
            style={styles.commentsKeyboard}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={styles.commentsModal}>
              <View style={styles.commentsHeader}>
                <Text style={styles.commentsTitle}>
                  {localize("Comments")}
                </Text>
                <Pressable onPress={() => setShowComments(false)}>
                  <Ionicons name="close" size={24} color="#111" />
                </Pressable>
              </View>

              <ScrollView style={styles.commentsList}>
                {comments.length === 0 ? (
                  <Text style={styles.commentsEmpty}>
                    {localize("No comments yet.")}
                  </Text>
                ) : (
                  comments.map((c) => (
                    <View key={c.id} style={styles.commentRow}>
                      <View style={styles.commentAvatar} />
                      <View>
                        <Text style={styles.commentUser}>{c.userName}</Text>
                        <Text style={styles.commentText}>{c.text}</Text>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>

              {/* COMMENT INPUT */}
              <View style={styles.commentInputRow}>
                <TextInput
                  style={styles.commentInput}
                  placeholder={localize("Add a comment…")}
                  placeholderTextColor="#777"
                  multiline
                  value={newComment}
                  onChangeText={setNewComment}
                />
                <Pressable onPress={handleAddComment}>
                  <Text style={styles.commentSend}>{localize("Send")}</Text>
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* MENU MODAL */}
      <Modal
        visible={showMenu}
        animationType="fade"
        transparent
        onRequestClose={() => setShowMenu(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setShowMenu(false)}
        >
          <View style={styles.menuContainer}>
            <Pressable style={styles.menuItem}>
              <Text style={styles.menuItemDanger}>
                {localize("Report post")}
              </Text>
            </Pressable>
            <View style={styles.menuDivider} />
            <Pressable
              style={styles.menuItem}
              onPress={() => setShowMenu(false)}
            >
              <Text style={styles.menuItemText}>{localize("Cancel")}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

/* ============================================================================
   STYLES
============================================================================ */

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#fff",
  },

  safeArea: { flex: 1, backgroundColor: "#fff" },

  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  headerTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111",
  },

  headerRight: {
    flexDirection: "row",
    columnGap: 20,
    alignItems: "center",
  },

  listContent: { paddingBottom: 32 },
  bannerWrapper: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#050505",
  },
  nativeAdFeedItem: {
    marginHorizontal: 16,
    marginBottom: 24,
  },
  emptyText: { textAlign: "center", marginTop: 16, color: "#888" },

  /* POST CARD */
  postCard: { marginBottom: 28 },

  postHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },

  postHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 10,
  },

  postAvatar: {
    width: 34,
    height: 34,
    backgroundColor: "#ddd",
    borderRadius: 17,
  },

  postUserName: { fontSize: 14, fontWeight: "700", color: "#111" },
  postClubName: { fontSize: 12, color: "#666" },

  postHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    columnGap: 10,
  },

  followButton: {
    backgroundColor: "#111",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  followButtonText: { color: "#fff", fontSize: 12, fontWeight: "600" },

  followingButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#ccc",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  followingButtonText: {
    fontSize: 12,
    fontWeight: "600",
    color: "#111",
  },

  /* MEDIA */
  postMediaWrapper: {
    width: "100%",
    aspectRatio: 4 / 5,
    backgroundColor: "#eee",
  },
  postMedia: { width: "100%", height: "100%" },

  bigHeartContainer: {
    position: "absolute",
    inset: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  bigHeart: { justifyContent: "center", alignItems: "center" },

  /* ACTIONS */
  postActionsRow: {
    paddingHorizontal: 12,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  postActionsLeft: { flexDirection: "row", columnGap: 16 },

  likesCount: { fontWeight: "700", marginBottom: 2 },

  postCaption: { fontSize: 14, color: "#222" },
  postCaptionUser: { fontWeight: "700" },
  postTime: { fontSize: 11, color: "#777", marginTop: 4 },

  postViewComments: {
    paddingHorizontal: 12,
    color: "#555",
    marginTop: 6,
    fontSize: 13,
  },

  /* COMMENTS MODAL */
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },

  commentsKeyboard: { flex: 1, justifyContent: "flex-end" },

  commentsModal: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 10,
    maxHeight: "70%",
  },

  commentsHeader: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#ddd",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  commentsTitle: { fontWeight: "600", fontSize: 16, color: "#111" },

  commentsList: { padding: 16 },
  commentsEmpty: { color: "#777" },

  commentRow: { flexDirection: "row", marginBottom: 12, columnGap: 10 },

  commentAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#ddd",
  },

  commentUser: { fontWeight: "600", fontSize: 13, color: "#111" },
  commentText: { fontSize: 13, color: "#333" },

  commentInputRow: {
    flexDirection: "row",
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#eee",
  },
  commentInput: {
    flex: 1,
    backgroundColor: "#f4f4f4",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    color: "#111",
  },
  commentSend: { color: "#007AFF", fontWeight: "600", fontSize: 14 },

  /* COMPOSER */
  composerContainer: {
    position: "absolute",
    inset: 0,
    backgroundColor: "#000",
  },
  composerTopBar: {
    paddingTop: 40,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  composerTopTitle: { color: "#fff", fontSize: 17, fontWeight: "600" },
  composerTopPublish: { color: "#4da3ff", fontSize: 16, fontWeight: "600" },

  composerScroll: { flex: 1 },
  composerScrollContent: { padding: 16 },

  mediaPreviewBox: {
    width: "100%",
    backgroundColor: "#111",
    borderRadius: 16,
    aspectRatio: 3 / 4,
    marginBottom: 20,
    overflow: "hidden",
  },
  mediaPreview: { width: "100%", height: "100%" },

  captionInputBetter: {
    minHeight: 90,
    backgroundColor: "#111",
    color: "#fff",
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
  },

  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#111",
    padding: 12,
    borderRadius: 12,
  },
  inputText: { marginLeft: 8, color: "#fff", fontSize: 15 },

  /* MENU */
  menuContainer: {
    marginHorizontal: 32,
    marginBottom: 40,
    backgroundColor: "#fff",
    borderRadius: 12,
    overflow: "hidden",
  },
  menuItem: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemText: { fontSize: 15, color: "#111" },
  menuItemDanger: { fontSize: 15, color: "#d90429", fontWeight: "600" },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#eee",
  },
});
