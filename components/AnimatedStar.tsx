import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

type AnimatedStarProps = {
  active: boolean;
  onPress: () => void;
};

export default function AnimatedStar({
  active,
  onPress,
}: AnimatedStarProps) {
  const scale = useSharedValue(1);

  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const press = () => {
    scale.value = withSpring(1.3);
    scale.value = withSpring(1);
    onPress();
  };

  return (
    <Pressable onPress={press}>
      <Animated.View style={anim}>
        <Ionicons
          name={active ? "star" : "star-outline"}
          size={24}
          color={active ? "#FBBF24" : "#666"}
        />
      </Animated.View>
    </Pressable>
  );
}
