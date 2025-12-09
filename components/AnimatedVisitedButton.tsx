import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

type AnimatedVisitedButtonProps = {
  isVisited: boolean;
  onToggle: () => void;
  COLORS: {
    accent: string;
    line: string;
    surfaceElev: string;
    textDim: string;
  };
};

export default function AnimatedVisitedButton({
  isVisited,
  onToggle,
  COLORS,
}: AnimatedVisitedButtonProps) {
  const pressScale = useSharedValue(1);
  const glow = useSharedValue(0);
  const progress = useSharedValue(isVisited ? 1 : 0);
  const ripple = useSharedValue(0);
  const waveShift = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(isVisited ? 1 : 0, {
      duration: 260,
    });
  }, [isVisited, progress]);

  const container = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
    shadowOpacity: glow.value,
    shadowRadius: glow.value * 26,
    shadowColor: COLORS.accent,
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      [COLORS.line, COLORS.accent]
    ),
    backgroundColor: COLORS.surfaceElev,
  }));

  const iconAnim = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(progress.value, [0, 1], [1, 1.16]) },
      { rotate: `${interpolate(progress.value, [0, 1], [0, -6])}deg` },
    ],
    opacity: interpolate(progress.value, [0, 1], [0.6, 1]),
  }));

  const textAnim = useAnimatedStyle(() => ({
    color: interpolateColor(
      progress.value,
      [0, 1],
      [COLORS.textDim, COLORS.accent]
    ),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [0, -2]) },
    ],
  }));

  const shimmer = useAnimatedStyle(() => ({
    opacity: progress.value * 0.25 + ripple.value * 0.4,
  }));

  const rippleAnim = useAnimatedStyle(() => ({
    opacity: ripple.value,
    transform: [{ scale: 1 + ripple.value * 0.7 }],
  }));

  const waveAnim = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(waveShift.value, [0, 1], [-40, 90]),
      },
    ],
    opacity: interpolate(progress.value, [0, 1], [0, 0.25]),
  }));

  const pressIn = () => {
    pressScale.value = withSpring(0.92, { stiffness: 280, damping: 18 });
  };

  const pressOut = () => {
    pressScale.value = withSpring(1, { damping: 12 });
  };

  const handlePress = () => {
    glow.value = isVisited ? 0.2 : 0.4;
    glow.value = withTiming(0, { duration: isVisited ? 220 : 480 });
    ripple.value = 0;
    waveShift.value = 0;
    ripple.value = withSequence(
      withTiming(0.9, { duration: 280 }),
      withTiming(0, { duration: 420 })
    );
    waveShift.value = withTiming(1, { duration: 900 });
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onToggle();
  };

  return (
    <Pressable onPress={handlePress} onPressIn={pressIn} onPressOut={pressOut}>
      <Animated.View
        style={[
          styles.btn,
          container,
          {
            borderWidth: StyleSheet.hairlineWidth,
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            styles.fill,
            shimmer,
            { backgroundColor: `${COLORS.accent}1A` },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.wave,
            waveAnim,
            { backgroundColor: `${COLORS.accent}33` },
          ]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ripple,
            rippleAnim,
            { borderColor: COLORS.accent },
          ]}
        />
        <Animated.View style={[iconAnim, styles.iconWrap]}>
          <Ionicons
            name={isVisited ? "eye" : "eye-outline"}
            size={16}
            color={isVisited ? COLORS.accent : COLORS.textDim}
          />
        </Animated.View>
        <Animated.Text style={[styles.text, textAnim]}>
          {isVisited ? "Already been" : "Mark as been"}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: "row",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    alignItems: "center",
    overflow: "hidden",
  },
  iconWrap: {
    marginRight: 6,
  },
  text: {
    fontSize: 13,
    fontWeight: "600",
  },
  fill: {
    borderRadius: 14,
  },
  ripple: {
    position: "absolute",
    width: "92%",
    height: "88%",
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wave: {
    position: "absolute",
    width: 60,
    height: "140%",
    borderRadius: 30,
    transform: [{ rotate: "25deg" }],
  },
});
