import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  Vibration,
  View,
} from "react-native";

import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { auth } from "../../firebase/firebaseConfig";
import { getPostById, getUserPosts, Post } from "../../firebase/posts";
import {
  addCommentToPost,
  listenToComments,
  Comment as PostComment,
} from "../../firebase/comments";
import { listenToLikes, setPostLike } from "../../firebase/likes";

const SCREEN_WIDTH = Dimensions.get("window").width;
type CommentWithAvatar = PostComment & { avatar?: string };
type PostWithAvatar = Post & { avatar?: string };

export default function PostScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();

  const [post, setPost] = useState<PostWithAvatar | null>(null);
  const [postsFromUser, setPostsFromUser] = useState<PostWithAvatar[]>([]);
  const [index, setIndex] = useState(0);

  const [comments, setComments] = useState<CommentWithAvatar[]>([]);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [sending, setSending] = useState(false);

  const [likesCount, setLikesCount] = useState(0);
  const [likedByMe, setLikedByMe] = useState(false);

  const user = auth.currentUser;

  /* ============================
        DOUBLE TAP LIKE
  ============================ */
  const likeScale = useSharedValue(1);
  const heartVisible = useSharedValue(0);

  const onDoubleTap = async () => {
    if (currentPost && user?.uid) {
      await setPostLike(currentPost.id, user.uid, true);
    }

    heartVisible.value = 1;
    Vibration.vibrate(40);

    likeScale.value = withSpring(1.12, { damping: 6 }, () => {
      likeScale.value = withSpring(1);
    });

    heartVisible.value = withTiming(0, { duration: 260 });
  };

  const animatedImage = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));

  const animatedHeart = useAnimatedStyle(() => ({
    opacity: heartVisible.value,
    transform: [{ scale: heartVisible.value ? 1 : 0.3 }],
  }));

  /* ============================
        PINCH ZOOM
  ============================ */
  const zoom = useSharedValue(1);

  const pinchGesture = Gesture.Pinch()
    .onUpdate((e) => {
      zoom.value = Math.max(1, Math.min(e.scale, 3));
    })
    .onEnd(() => {
      zoom.value = withSpring(1);
    });

  const pinchStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zoom.value }],
  }));

  /* ============================
        SWIPE ENTRE POSTS
  ============================ */
  const translateX = useSharedValue(0);

  const carouselPosts = useMemo(
    () => (postsFromUser.length ? postsFromUser : post ? [post] : []),
    [postsFromUser, post]
  );

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      translateX.value = e.translationX - index * SCREEN_WIDTH;
    })
    .onEnd((e) => {
      const threshold = SCREEN_WIDTH * 0.23;
      const maxIndex = Math.max(0, carouselPosts.length - 1);

      if (e.translationX < -threshold && index < maxIndex) {
        const next = index + 1;
        setIndex(next);
        translateX.value = withTiming(-next * SCREEN_WIDTH);
      } else if (e.translationX > threshold && index > 0) {
        const prev = index - 1;
        setIndex(prev);
        translateX.value = withTiming(-prev * SCREEN_WIDTH);
      } else {
        translateX.value = withTiming(-index * SCREEN_WIDTH);
      }
    });

  const sliderStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const currentPost = carouselPosts[index] || post;

  /* ============================
        FETCH POST + POSTS USER
  ============================ */
  useEffect(() => {
    if (!id) return;

    getPostById(String(id)).then((p) => {
      if (!p) return;
      setPost(p);

      if (p.userId) {
        getUserPosts(p.userId).then((list) => {
          setPostsFromUser(list);

          const idx = list.findIndex((x) => x.id === p.id);
          if (idx >= 0) {
            setIndex(idx);
            translateX.value = -idx * SCREEN_WIDTH;
          }
        });
      }
    });
  }, [id]);

  /* ============================
        COMMENTS LISTENER
  ============================ */
  useEffect(() => {
    if (!currentPost?.id) return;

    return listenToComments(currentPost.id, (list) => {
      setComments(list as CommentWithAvatar[]);
    });
  }, [currentPost?.id]);

  /* ============================
        LIKES LISTENER
  ============================ */
  useEffect(() => {
    if (!currentPost?.id) return;

    return listenToLikes(
      currentPost.id,
      user?.uid ?? null,
      ({ likedByMe: liked, count }) => {
        setLikesCount(count);
        setLikedByMe(liked);
      }
    );
  }, [currentPost?.id, user?.uid]);

  if (!post || !currentPost) return null;

  const createdAt =
    currentPost.createdAt?.toDate?.() || currentPost.createdAt || null;
  const formattedDate = createdAt
    ? createdAt.toLocaleDateString()
    : "";

  const images = currentPost.mediaUrls?.length
    ? currentPost.mediaUrls
    : [currentPost.mediaUrl];

  /* ============================
        ACTIONS
  ============================ */
  const handleToggleLike = async () => {
    if (user?.uid && currentPost?.id) {
      await setPostLike(currentPost.id, user.uid, !likedByMe);
    }
  };

  const handleSendComment = async () => {
    const text = commentText.trim();
    if (!text || !user?.uid || !currentPost) return;

    setSending(true);
    await addCommentToPost({
      postId: currentPost.id,
      userId: user.uid,
      userName: user.displayName || "NightAdvisor user",
      text,
    });
    setCommentText("");
    setSending(false);
  };

  /* ============================
        MENTIONS + HASHTAGS
  ============================ */
  const renderCaption = (caption: string) => {
    if (!caption) return null;
    const parts = caption.split(/(\s+)/);

    return (
      <Text style={styles.caption}>
        <Text style={styles.bold}>{currentPost.userName} </Text>
        {parts.map((part, i) => {
          if (part.startsWith("@"))
            return (
              <Text
                key={i}
                style={styles.mention}
                onPress={() => router.push(`/user/${part.slice(1)}`)}
              >
                {part}
              </Text>
            );
          if (part.startsWith("#"))
            return (
              <Text
                key={i}
                style={styles.hashtag}
                onPress={() =>
                  router.push({
                    pathname: "/search",
                    params: { q: part },
                  })
                }
              >
                {part}
              </Text>
            );
          return <Text key={i}>{part}</Text>;
        })}
      </Text>
    );
  };

  return (
    <Animated.View
      style={{ flex: 1, backgroundColor: "#000" }}
      entering={FadeIn.duration(180)}
    >
      {/* HEADER */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={26} color="#fff" />
        </Pressable>

        <View style={styles.headerCenter}>
          <Image
            source={{
              uri: currentPost.avatar || "https://i.pravatar.cc/150",
            }}
            style={styles.avatar}
          />
          <Text style={styles.username}>{currentPost.userName}</Text>
        </View>

        <Ionicons name="ellipsis-horizontal" size={22} color="#fff" />
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* CARROUSEL IMAGES */}
        <GestureDetector gesture={panGesture}>
          <Animated.View
            style={[
              { flexDirection: "row", width: SCREEN_WIDTH * carouselPosts.length },
              sliderStyle,
            ]}
          >
            {carouselPosts.map((p) => {
              const imgs = p.mediaUrls?.length ? p.mediaUrls : [p.mediaUrl];

              return (
                <View key={p.id} style={{ width: SCREEN_WIDTH }}>
                  {imgs.map((img, idx) => (
                    <GestureDetector key={idx} gesture={pinchGesture}>
                      <Pressable onLongPress={onDoubleTap}>
                        <Animated.Image
                          source={{ uri: img }}
                          style={[styles.image, animatedImage, pinchStyle]}
                        />
                        <Animated.View style={[styles.bigHeart, animatedHeart]}>
                          <Ionicons name="heart" size={100} color="#fff" />
                        </Animated.View>
                      </Pressable>
                    </GestureDetector>
                  ))}
                </View>
              );
            })}
          </Animated.View>
        </GestureDetector>

        {/* DOTS */}
        {images.length > 1 && (
          <View style={styles.dotsRow}>
            {images.map((_, i) => (
              <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
            ))}
          </View>
        )}

        {/* ACTION BAR */}
        <View style={styles.actions}>
          <Pressable onPress={handleToggleLike}>
            <Ionicons
              name={likedByMe ? "heart" : "heart-outline"}
              size={28}
              color={likedByMe ? "#ff3355" : "#fff"}
            />
          </Pressable>

          <Pressable onPress={() => setCommentsOpen(true)} style={{ marginLeft: 12 }}>
            <Ionicons name="chatbubble-outline" size={28} color="#fff" />
          </Pressable>

          <Ionicons name="paper-plane-outline" size={28} color="#fff" style={{ marginLeft: 12 }} />
          <View style={{ flex: 1 }} />
          <Ionicons name="bookmark-outline" size={28} color="#fff" />
        </View>

        {/* LIKES */}
        {likesCount > 0 && (
          <Text style={styles.likesText}>
            Liked by {likesCount} user{likesCount > 1 ? "s" : ""}
          </Text>
        )}

        {/* CAPTION */}
        <View style={styles.info}>{renderCaption(currentPost.caption)}</View>

        {/* DATE */}
        {formattedDate && <Text style={styles.date}>{formattedDate}</Text>}
      </ScrollView>

      {/* COMMENTS BOTTOM SHEET */}
      <Modal visible={commentsOpen} transparent animationType="slide">
        <View style={styles.commentsBackdrop}>
          <Pressable style={{ flex: 1 }} onPress={() => setCommentsOpen(false)} />
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            style={styles.commentsSheet}
          >
            <View style={styles.commentsHeader}>
              <Text style={styles.commentsTitle}>Comments</Text>
              <Pressable onPress={() => setCommentsOpen(false)}>
                <Ionicons name="close" size={22} color="#fff" />
              </Pressable>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14 }}>
              {comments.length === 0 ? (
                <Text style={{ color: "#aaa" }}>No comments yet.</Text>
              ) : (
                comments.map((c) => {
                  const created =
                    c.createdAt?.toDate?.() || c.createdAt || null;

                  return (
                    <View key={c.id} style={styles.commentRow}>
                      <Image
                        source={{
                          uri: c.avatar || `https://i.pravatar.cc/120?u=${c.userId}`,
                        }}
                        style={styles.commentAvatar}
                      />

                      <View style={{ flex: 1 }}>
                        <Text style={styles.commentText}>
                          <Text style={{ fontWeight: "700" }}>{c.userName} </Text>
                          {c.text}
                        </Text>

                        {created && (
                          <Text style={styles.commentDate}>
                            {created.toLocaleDateString()}
                          </Text>
                        )}
                      </View>

                    </View>
                  );
                })
              )}
            </ScrollView>

            <View style={styles.commentInputRow}>
              <TextInput
                placeholder="Add a comment…"
                placeholderTextColor="#777"
                value={commentText}
                onChangeText={setCommentText}
                style={styles.commentInput}
              />
              <Pressable onPress={handleSendComment} disabled={!commentText.trim() || sending}>
                <Text style={{ color: "#4f9cff", fontWeight: "700" }}>Send</Text>
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </Animated.View>
  );
}

/* ============================
      STYLES
============================ */
const styles = StyleSheet.create({
  header: {
    paddingTop: 50,
    paddingHorizontal: 12,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerCenter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 20,
  },
  username: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
  },
  image: {
    width: SCREEN_WIDTH,
    height: 430,
    backgroundColor: "#111",
  },
  bigHeart: {
    position: "absolute",
    top: "40%",
    left: "37%",
  },
  dotsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
    marginTop: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 4,
    backgroundColor: "#555",
  },
  dotActive: {
    backgroundColor: "#fff",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  likesText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
    paddingHorizontal: 12,
    marginTop: -4,
  },
  info: {
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  caption: {
    color: "#fff",
    fontSize: 15,
    lineHeight: 21,
  },
  bold: {
    fontWeight: "700",
  },
  mention: {
    color: "#4f9cff",
  },
  hashtag: {
    color: "#4f9cff",
  },
  date: {
    color: "#777",
    fontSize: 11,
    paddingHorizontal: 12,
    marginBottom: 12,
  },

  commentsBackdrop: {
    flex: 1,
    backgroundColor: "#0008",
    justifyContent: "flex-end",
  },
  commentsSheet: {
    backgroundColor: "#111",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "75%",
    overflow: "hidden",
  },
  commentsHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#222",
  },
  commentsTitle: {
    flex: 1,
    textAlign: "center",
    color: "#fff",
    fontWeight: "700",
    fontSize: 16,
  },
  commentRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 10,
  },
  commentAvatar: {
    width: 30,
    height: 30,
    borderRadius: 18,
    marginRight: 10,
  },
  commentText: {
    color: "#fff",
    fontSize: 14,
  },
  commentDate: {
    color: "#777",
    fontSize: 11,
    marginTop: 3,
  },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopColor: "#222",
    borderTopWidth: 1,
    padding: 10,
  },
  commentInput: {
    flex: 1,
    color: "#fff",
    backgroundColor: "#222",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginRight: 8,
  },
});
