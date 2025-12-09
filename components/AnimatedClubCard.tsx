import React from "react";
import {
  Image,
  ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
    FadeInUp,
    FadeOut,
    useAnimatedStyle,
    useSharedValue,
    withSpring,
} from "react-native-reanimated";

type AnimatedClubCardProps = {
  item: {
    id: string;
    name: string;
    address?: string | null;
  };
  onPress: () => void;
  imageSource: ImageSourcePropType;
};

export default function AnimatedClubCard({
  item,
  onPress,
  imageSource,
}: AnimatedClubCardProps) {
  const pressScale = useSharedValue(1);

  const scaleAnim = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  return (
    <Animated.View
      entering={FadeInUp.duration(250).delay(Math.random() * 120)}
      exiting={FadeOut}
      style={scaleAnim}
    >
      <Pressable
        onPressIn={() => {
          pressScale.value = withSpring(0.95, { damping: 12 });
        }}
        onPressOut={() => {
          pressScale.value = withSpring(1, { damping: 12 });
        }}
        onPress={onPress}
        style={styles.card}
      >
        <Image source={imageSource} style={styles.img} />
        <View style={styles.body}>
          <Text style={styles.name} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.address} numberOfLines={1}>
            {item.address}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#222",
    borderRadius: 12,
    overflow: "hidden",
    width: "100%",
    marginBottom: 14,
  },
  img: {
    width: "100%",
    height: 140,
    backgroundColor: "#1a1a1a",
  },
  body: {
    padding: 10,
  },
  name: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 14,
  },
  address: {
    color: "#cfcfcf",
    fontSize: 12,
    marginTop: 2,
  },
});
