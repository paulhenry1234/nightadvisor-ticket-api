import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable } from "react-native";
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from "react-native-reanimated";

type Props = {
  active: boolean;
  iconActive: keyof typeof Ionicons.glyphMap;
  iconInactive: keyof typeof Ionicons.glyphMap;
  activeColor: string;
  inactiveColor?: string;
  size?: number;
  onPress: () => void;
};

export default function AnimatedIconButton({
  active,
  iconActive,
  iconInactive,
  activeColor,
  inactiveColor = "#C5CBD4",
  size = 20,
  onPress,
}: Props) {
  const scale = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    scale.value = withSpring(1.5, { mass: 0.4, damping: 10 });
    scale.value = withSpring(1);
    Haptics.selectionAsync();
    onPress();
  };

  return (
    <Pressable onPress={handlePress}>
      <Animated.View style={anim}>
        <Ionicons
          name={active ? iconActive : iconInactive}
          size={size}
          color={active ? activeColor : inactiveColor}
        />
      </Animated.View>
    </Pressable>
  );
}
