// /components/ClubCardPro.tsx
// -----------------------------------------------------------------------------
// NIGHTADVISOR — CLUB CARD PRO (LETTERBOXD STYLE)
// -----------------------------------------------------------------------------

import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSequence,
    withSpring,
    withTiming,
} from "react-native-reanimated";
import useClubRatings from "../useClubRatings";

const COLORS = {
  bg: "#161616",
  surface: "#1D1D1D",
  surfaceElev: "#222222",
  text: "#F5F5F5",
  textDim: "#C5CBD4",
  textMute: "#848E9C",
  accent: "#8A2BE2",
  danger: "#F97373",
};

export type ClubCardProProps = {
  club: {
    id: string;
    name: string;
    address?: string;
    rating?: number | null;
    user_ratings_total?: number | null;
    image?: any;
  };

  isVisited: boolean;
  isFavorite: boolean;

  onPress: () => void;
  onToggleVisited: () => void;
  onToggleFavorite: () => void;

  localImage?: any; // optionnel
};

export default function ClubCardPro({
  club,
  isVisited,
  isFavorite,
  onPress,
  onToggleVisited,
  onToggleFavorite,
  localImage,
}: ClubCardProProps) {
  // LIVE RATINGS (NightAdvisor Firestore)
  const { avg, count } = useClubRatings(club.id);

  // CARD PRESS ANIMATION
  const scale = useSharedValue(1);

  const animatePressIn = () => {
    scale.value = withTiming(0.95, { duration: 80 });
  };

  const animatePressOut = () => {
    scale.value = withSpring(1, {
      damping: 14,
      stiffness: 160,
    });
  };

  const rStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  // ICON FEEDBACK ANIMATION (heart + eye)
  const animateIcon = useCallback(() => {
    Haptics.selectionAsync();
    scale.value = withSequence(
      withSpring(0.92, { damping: 10, stiffness: 260 }),
      withSpring(1, { damping: 14, stiffness: 260 })
    );
  }, []);

  // IMAGE PRIORITY (local > provided > fallback)
  const imgSource =
    localImage
      ? localImage
      : club.image
      ? { uri: club.image }
      : { uri: "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=500" };

  return (
    <Animated.View style={[styles.card, rStyle]}>
      <Pressable
        onPressIn={animatePressIn}
        onPressOut={animatePressOut}
        onPress={onPress}
        style={{ flex: 1 }}
      >
        {/* IMAGE */}
        <Image source={imgSource} style={styles.image} />

        {/* OVERLAY ACTIONS (EYE + HEART) */}
        <View style={styles.buttonsRow}>
          {/* VISITED */}
          <Pressable
            onPress={() => {
              animateIcon();
              onToggleVisited();
            }}
            style={[
              styles.iconButton,
              isVisited && { backgroundColor: "#4ade80" },
            ]}
            hitSlop={8}
          >
            <Ionicons
              name={isVisited ? "checkmark-circle" : "eye-outline"}
              size={17}
              color={isVisited ? "#000" : COLORS.text}
            />
          </Pressable>

          {/* FAVORITE */}
          <Pressable
            onPress={() => {
              animateIcon();
              onToggleFavorite();
            }}
            style={[
              styles.iconButton,
              isFavorite && { backgroundColor: COLORS.danger },
            ]}
            hitSlop={8}
          >
            <Ionicons
              name={isFavorite ? "heart" : "heart-outline"}
              size={17}
              color={isFavorite ? "#FFF" : COLORS.text}
            />
          </Pressable>
        </View>

        {/* BODY */}
        <View style={styles.body}>
          {/* NAME */}
          <Text numberOfLines={2} style={styles.name}>
            {club.name}
          </Text>

          {/* ADDRESS */}
          {club.address ? (
            <Text numberOfLines={1} style={styles.address}>
              {club.address}
            </Text>
          ) : null}

          {/* RATINGS ROW (Google ⭐ + Nightadvisor 💜) */}
          <View style={styles.badgesRow}>
            {/* Google */}
            <View style={styles.badge}>
              <Text style={styles.badgeText}>
                ⭐ {club.rating ? club.rating.toFixed(1) : "—"}
              </Text>
              {club.user_ratings_total != null && (
                <Text style={styles.badgeCount}>
                  ({club.user_ratings_total})
                </Text>
              )}
            </View>

            {/* NightAdvisor */}
            <View style={[styles.badge, { backgroundColor: COLORS.surface }]}>
              <Text style={[styles.badgeText, { color: COLORS.accent }]}>
                💜 {avg ? avg.toFixed(1) : "New"}
              </Text>
              {avg != null && (
                <Text style={styles.badgeCount}>({count})</Text>
              )}
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  /* CARD */
  card: {
    width: "48%",
    backgroundColor: COLORS.surfaceElev,
    borderRadius: 14,
    marginBottom: 16,
    overflow: "hidden",
  },

  /* IMAGE */
  image: {
    width: "100%",
    height: 150,
    borderRadius: 0,
    backgroundColor: COLORS.surface,
  },

  /* BODY */
  body: {
    padding: 10,
  },

  name: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: "700",
  },

  address: {
    color: COLORS.textMute,
    fontSize: 11,
    marginTop: 3,
  },

  /* RATINGS */
  badgesRow: {
    flexDirection: "row",
    marginTop: 8,
    gap: 6,
    alignItems: "center",
  },

  badge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.surfaceElev,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },

  badgeText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: "700",
  },

  badgeCount: {
    marginLeft: 4,
    color: COLORS.textMute,
    fontSize: 10,
  },

  /* OVERLAY BUTTONS */
  buttonsRow: {
    position: "absolute",
    top: 8,
    right: 8,
    flexDirection: "row",
    gap: 8,
  },

  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 999,
    backgroundColor: "#0007",
    justifyContent: "center",
    alignItems: "center",
  },
});
