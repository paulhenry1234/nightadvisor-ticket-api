import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useMemo } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";

const SPARK_ANGLES = [12, 138, 258];

type AnimatedLikeButtonProps = {
  isLiked: boolean;
  onToggle: () => void;
  COLORS: { danger: string; text: string; textDim: string };
};

export default function AnimatedLikeButton({
  isLiked,
  onToggle,
  COLORS,
}: AnimatedLikeButtonProps) {
  const pressScale = useSharedValue(1);
  const ripple = useSharedValue(0);
  const likedProgress = useSharedValue(isLiked ? 1 : 0);
  const sparkBurst = useSharedValue(0);
  const pop = useSharedValue(0);

  useEffect(() => {
    likedProgress.value = withSpring(isLiked ? 1 : 0, {
      stiffness: 240,
      damping: 18,
    });
  }, [isLiked, likedProgress]);

  const heartAnim = useAnimatedStyle(() => {
    const base = interpolate(likedProgress.value, [0, 1], [1, 1.12]);
    return {
      transform: [{ scale: base * pressScale.value }],
    };
  });

  const rippleAnim = useAnimatedStyle(() => ({
    opacity: ripple.value,
    transform: [{ scale: 1 + ripple.value * 1.4 }],
  }));

  const glowAnim = useAnimatedStyle(() => ({
    opacity: likedProgress.value * 0.3 + sparkBurst.value * 0.4,
    transform: [{ scale: 1 + likedProgress.value * 0.2 + sparkBurst.value * 0.1 }],
  }));

  const sparkElements = useMemo(
    () =>
      SPARK_ANGLES.map((angle) => (
        <Spark
          key={angle}
          progress={sparkBurst}
          angle={angle}
          color={COLORS.danger}
        />
      )),
    [sparkBurst, COLORS.danger]
  );

  const handlePress = () => {
    const nextState = !isLiked;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    pressScale.value = withSequence(
      withSpring(0.88, { stiffness: 300, damping: 18 }),
      withSpring(1.18, { stiffness: 180, damping: 12 }),
      withSpring(1, { damping: 12 })
    );

    if (nextState) {
      ripple.value = 0;
      sparkBurst.value = 0;
      pop.value = 0;
      ripple.value = withSequence(
        withTiming(0.75, { duration: 160 }),
        withTiming(0, { duration: 320 })
      );
      sparkBurst.value = withSequence(
        withTiming(1, { duration: 200 }),
        withTiming(0, { duration: 400 })
      );
      pop.value = withSequence(
        withTiming(1, { duration: 200 }),
        withTiming(0, { duration: 420 })
      );
    } else {
      ripple.value = 0;
      sparkBurst.value = withTiming(0, { duration: 200 });
      pop.value = withTiming(0, { duration: 180 });
    }
    onToggle();
  };

  return (
    <Pressable onPress={handlePress} hitSlop={10}>
      <Animated.View style={styles.wrapper}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            glowAnim,
            { backgroundColor: `${COLORS.danger}33` },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ripple,
            rippleAnim,
            {
              borderColor: COLORS.danger,
              backgroundColor: `${COLORS.danger}22`,
            },
          ]}
        />
        <Animated.View style={heartAnim}>
          <Ionicons
            name={isLiked ? "heart" : "heart-outline"}
            size={20}
            color={isLiked ? COLORS.danger : COLORS.textDim}
          />
        </Animated.View>
        <PopHeart progress={pop} color={COLORS.danger} tint={COLORS.text} />
        {sparkElements}
      </Animated.View>
    </Pressable>
  );
}

const Spark = ({
  progress,
  angle,
  color,
}: {
  progress: SharedValue<number>;
  angle: number;
  color: string;
}) => {
  const style = useAnimatedStyle(() => {
    const radians = (angle * Math.PI) / 180;
    const distance = progress.value * 18;
    return {
      opacity: progress.value,
      transform: [
        { translateX: Math.cos(radians) * distance },
        { translateY: Math.sin(radians) * distance },
        { scale: 0.4 + progress.value * 0.6 },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.spark,
        style,
        {
          backgroundColor: color,
        },
      ]}
    />
  );
};

const PopHeart = ({
  progress,
  color,
  tint,
}: {
  progress: SharedValue<number>;
  color: string;
  tint: string;
}) => {
  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [
      {
        translateY: interpolate(progress.value, [0, 1], [0, -18]),
      },
      {
        scale: 0.7 + progress.value * 0.4,
      },
    ],
  }));

  return (
    <Animated.View pointerEvents="none" style={[styles.popHeart, style]}>
      <Ionicons name="heart" size={14} color={color} />
      <Ionicons
        name="heart"
        size={10}
        style={{ marginLeft: -6, marginTop: -3 }}
        color={`${tint}AA`}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  glow: {
    position: "absolute",
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  ripple: {
    position: "absolute",
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
  },
  spark: {
    position: "absolute",
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  popHeart: {
    position: "absolute",
    top: -4,
    flexDirection: "row",
  },
});
