import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

type AnimatedChipProps = {
  label: string;
  active?: boolean;
  onPress: () => void;
  COLORS: { accent: string };
};

export default function AnimatedChip({
  label,
  active = false,
  onPress,
  COLORS,
}: AnimatedChipProps) {
  const scale = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        scale.value = withSpring(0.9);
        scale.value = withSpring(1);
        onPress();
      }}
    >
      <Animated.View
        style={[
          styles.chip,
          active && { backgroundColor: COLORS.accent },
          anim,
        ]}
      >
        <Text style={[styles.text, active && { color: "#fff" }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#242424",
    marginRight: 8,
  },
  text: {
    color: "#cfd2d8",
    fontSize: 12,
    fontWeight: "600",
  },
});
