// components/SnapPager.tsx
import { useRouter } from "expo-router";
import React from "react";
import { useWindowDimensions } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

const ROUTES = ["index", "search", "foryou", "friends", "profile"];

type SnapPagerProps = {
  currentIndex: number;
  children: React.ReactNode;
};

export default function SnapPager({
  currentIndex,
  children,
}: SnapPagerProps) {
  const router = useRouter();
  const { width } = useWindowDimensions();

  const x = useSharedValue(-currentIndex * width);

  const goTo = (i: number) => {
    router.replace(`/(tabs)/${ROUTES[i]}`);
  };

  const gesture = Gesture.Pan()
    .activeOffsetX([-5, 5])
    .onUpdate((e) => {
      x.value = e.translationX - currentIndex * width;
    })
    .onEnd((e) => {
      const dx = e.translationX + e.velocityX * 0.3;

      let target = currentIndex;

      if (dx < -80 && currentIndex < ROUTES.length - 1) target++;
      else if (dx > 80 && currentIndex > 0) target--;

      x.value = withSpring(-target * width, {
        damping: 12,
        stiffness: 130,
        mass: 0.55,
      });

      if (target !== currentIndex) runOnJS(goTo)(target);
    });

  const stylePager = useAnimatedStyle(() => ({
    width: ROUTES.length * width,
    flexDirection: "row",
    transform: [{ translateX: x.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ flex: 1, overflow: "hidden" }]}>
        <Animated.View style={stylePager}>{children}</Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}
