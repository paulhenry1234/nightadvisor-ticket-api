import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from "react-native-reanimated";

type Props = {
  label: string;
  active: boolean;
  iconActive: keyof typeof Ionicons.glyphMap;
  iconInactive: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  activeColor: string;
  inactiveColor?: string;
};

export default function AnimatedPill({
  label,
  active,
  iconActive,
  iconInactive,
  activeColor,
  inactiveColor = "#C5CBD4",
  onPress,
}: Props) {
  const scale = useSharedValue(1);
  const glow = useSharedValue(0);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    shadowOpacity: glow.value,
    shadowRadius: glow.value * 12,
  }));

  const textAnim = useAnimatedStyle(() => ({
    opacity: withTiming(1),
    transform: [{ translateY: withSpring(active ? -1 : 0) }],
  }));

  const iconAnim = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(active ? 1.2 : 1) }],
    opacity: withTiming(active ? 1 : 0.7),
  }));

  const pressIn = () => {
    scale.value = withSpring(0.88, { damping: 14 });
  };

  const pressOut = () => {
    scale.value = withSpring(1, { damping: 12 });
  };

  const handlePress = () => {
    glow.value = 0.25;
    glow.value = withTiming(0, { duration: 250 });

    Haptics.selectionAsync();
    onPress();
  };

  return (
    <Pressable onPress={handlePress} onPressIn={pressIn} onPressOut={pressOut}>
      <Animated.View
        style={[
          styles.wrapper,
          {
            backgroundColor: active ? "#2B2B2B" : "#1F1F1F",
            shadowColor: activeColor,
          },
          anim,
        ]}
      >
        <Animated.View style={iconAnim}>
          <Ionicons
            name={active ? iconActive : iconInactive}
            size={16}
            color={active ? activeColor : inactiveColor}
            style={{ marginRight: 6 }}
          />
        </Animated.View>

        <Animated.Text
          style={[
            styles.label,
            {
              color: active ? activeColor : inactiveColor,
              fontWeight: active ? "700" : "500",
            },
            textAnim,
          ]}
        >
          {label}
        </Animated.Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  label: {
    fontSize: 13,
  },
});
