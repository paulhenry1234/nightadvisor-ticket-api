// app/splash.tsx
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  InteractionManager,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { STORAGE_KEYS } from "../constants/storage";
import { useAuth } from "./context/AuthProvider";

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get("window");
const STAR_POSITIONS = [
  { top: SCREEN_HEIGHT * 0.18, left: SCREEN_WIDTH * 0.15 },
  { top: SCREEN_HEIGHT * 0.3, right: SCREEN_WIDTH * 0.1 },
  { bottom: SCREEN_HEIGHT * 0.22, left: SCREEN_WIDTH * 0.22 },
  { bottom: SCREEN_HEIGHT * 0.3, right: SCREEN_WIDTH * 0.18 },
];

export default function Splash() {
  const router = useRouter();
  const { user, initializing } = useAuth();
  const fadeIntro = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(40)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  const starAnimations = useRef(
    STAR_POSITIONS.map(() => new Animated.Value(0))
  ).current;
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const MIN_DISPLAY_MS = 3200;
  const [splashDone, setSplashDone] = useState(false);

  useEffect(() => {
    let mounted = true;
    const start = Date.now();

    const interactionHandle = InteractionManager.runAfterInteractions(() => {
      const elapsed = Date.now() - start;
      const remaining = Math.max(MIN_DISPLAY_MS - elapsed, 0);

      hideTimer.current = setTimeout(() => {
        if (mounted) setSplashDone(true);
      }, remaining);
    });

    return () => {
      mounted = false;
      interactionHandle.cancel();
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIntro, {
        toValue: 1,
        duration: 1200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(slideUp, {
        toValue: 0,
        duration: 1200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    const rippleLoop = Animated.loop(
      Animated.timing(ripple, {
        toValue: 1,
        duration: 2200,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      })
    );

    const orbitLoop = Animated.loop(
      Animated.timing(orbit, {
        toValue: 1,
        duration: 6000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const starLoops = starAnimations.map((anim, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(index * 400),
          Animated.timing(anim, {
            toValue: 1,
            duration: 1500,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(anim, {
            toValue: 0,
            duration: 1500,
            easing: Easing.in(Easing.quad),
            useNativeDriver: true,
          }),
        ])
      )
    );

    rippleLoop.start();
    orbitLoop.start();
    starLoops.forEach((loop) => loop.start());

    return () => {
      rippleLoop.stop();
      orbitLoop.stop();
      starLoops.forEach((loop) => loop.stop());
    };
  }, [fadeIntro, slideUp, ripple, orbit, starAnimations]);

  useEffect(() => {
    if (!splashDone || initializing) return;
    let cancelled = false;

    const decide = async () => {
      try {
        const onboarded = await AsyncStorage.getItem(STORAGE_KEYS.onboarding);
        if (cancelled) return;
        if (user) {
          router.replace("/(tabs)");
          return;
        }
        if (onboarded) router.replace("/auth/login");
        else router.replace("/auth/onboarding");
      } catch {
        if (!cancelled) router.replace("/auth/login");
      }
    };

    decide();

    return () => {
      cancelled = true;
    };
  }, [splashDone, initializing, user, router]);

  const rippleScale = ripple.interpolate({
    inputRange: [0, 1],
    outputRange: [0.8, 1.3],
  });

  const rippleOpacity = ripple.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0],
  });

  const orbitRotation = orbit.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.gradientBackdrop}>
        <View style={[styles.gradientLayer, styles.gradientTop]} />
        <View style={[styles.gradientLayer, styles.gradientBottom]} />
      </View>

      {starAnimations.map((anim, index) => (
        <Animated.View
          key={`star-${index}`}
          style={[
            styles.star,
            STAR_POSITIONS[index],
            {
              opacity: anim,
              transform: [
                {
                  scale: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.4, 1.2],
                  }),
                },
              ],
            },
          ]}
        />
      ))}

      <Animated.View
        style={[
          styles.ripple,
          {
            opacity: rippleOpacity,
            transform: [{ scale: rippleScale }],
          },
        ]}
      />

      <Animated.View
        style={[styles.orbit, { transform: [{ rotate: orbitRotation }] }]}
      >
        <View style={styles.orbitLine} />
        <View style={[styles.orbitLine, styles.orbitLineReverse]} />
      </Animated.View>

      <Animated.View
        style={[
          styles.badge,
          { opacity: fadeIntro, transform: [{ translateY: slideUp }] },
        ]}
      >
        <View style={styles.badgeGlow} />
        <Text style={styles.badgeInitial}>N</Text>
      </Animated.View>

      <Animated.View
        style={[
          styles.titleBlock,
          { opacity: fadeIntro, transform: [{ translateY: slideUp }] },
        ]}
      >
        <Text style={styles.brand}>NightAdvisor</Text>
        <Text style={styles.tagline}>Nights, curated with intention.</Text>

        <View style={styles.metaRow}>
          <View style={styles.metaPill}>
            <Text style={styles.metaText}>Clubs</Text>
          </View>
          <View style={styles.metaPill}>
            <Text style={styles.metaText}>Moments</Text>
          </View>
          <View style={styles.metaPill}>
            <Text style={styles.metaText}>Insiders</Text>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#010209",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  gradientBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  gradientLayer: {
    position: "absolute",
    width: "120%",
    height: "70%",
    borderRadius: 300,
    opacity: 0.45,
    transform: [{ rotate: "-12deg" }],
  },
  gradientTop: {
    top: "-20%",
    left: "-10%",
    backgroundColor: "#41177C",
  },
  gradientBottom: {
    bottom: "-25%",
    right: "-15%",
    backgroundColor: "#052C5E",
  },
  star: {
    position: "absolute",
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#F5F0FF",
  },
  ripple: {
    position: "absolute",
    width: 360,
    height: 360,
    borderRadius: 180,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(62, 51, 135, 0.2)",
  },
  orbit: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    alignItems: "center",
    justifyContent: "center",
  },
  orbitLine: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    borderWidth: 1.2,
    borderColor: "rgba(255,255,255,0.1)",
    borderLeftColor: "transparent",
    borderBottomColor: "transparent",
  },
  orbitLineReverse: {
    transform: [{ rotate: "160deg" }],
    borderRightColor: "transparent",
    borderTopColor: "transparent",
  },
  badge: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "#050510",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5227FF",
    shadowOpacity: 0.6,
    shadowRadius: 35,
    shadowOffset: { width: 0, height: 0 },
  },
  badgeGlow: {
    position: "absolute",
    width: "70%",
    height: "70%",
    borderRadius: 999,
    backgroundColor: "rgba(130, 122, 255, 0.15)",
  },
  badgeInitial: {
    fontSize: 64,
    color: "#FFFFFF",
    fontWeight: "700",
    letterSpacing: 12,
  },
  titleBlock: {
    marginTop: 36,
    alignItems: "center",
  },
  brand: {
    fontSize: 34,
    color: "#FDF3FF",
    letterSpacing: 2,
    fontWeight: "600",
  },
  tagline: {
    marginTop: 10,
    fontSize: 15,
    color: "#A9B0C8",
    letterSpacing: 1,
  },
  metaRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 24,
  },
  metaPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  metaText: {
    color: "#E5E2F6",
    fontSize: 12,
    letterSpacing: 1,
  },
});
