// app/auth/onboarding.tsx
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useCallback, useState } from "react";
import {
  Alert,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { STORAGE_KEYS } from "../../constants/storage";
import { useAuth } from "../context/AuthProvider";

const FEATURES = [
  "Venue drops curated nightly",
  "Lists you can build with friends",
  "Private or public – you decide",
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { continueAsGuest } = useAuth();
  const [loadingGuest, setLoadingGuest] = useState(false);

  const markOnboarded = useCallback(async () => {
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.onboarding, "1");
    } catch {}
  }, []);

  const handleEmail = async () => {
    await markOnboarded();
    router.replace("/auth/login");
  };

  const handleGuest = async () => {
    if (loadingGuest) return;
    try {
      setLoadingGuest(true);
      const user = await continueAsGuest();
      await markOnboarded();
      if (user) router.replace("/(tabs)");
    } catch (e) {
      console.log("guest auth error", e);
      Alert.alert("NightAdvisor", "Unable to start as guest. Please retry.");
    } finally {
      setLoadingGuest(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.backdrop}>
        <View style={[styles.orb, styles.orbTop]} />
        <View style={[styles.orb, styles.orbBottom]} />
      </View>

      <View style={styles.heroBlock}>
        <Text style={styles.kicker}>NIGHTADVISOR</Text>
        <Text style={styles.title}>
          Explore the best clubs.{"\n"}Anywhere.
        </Text>
        <Text style={styles.subtitle}>
          Follow tastemakers, build lists with your circle and unlock the latest
          drops from your favorite venues.
        </Text>
      </View>

      <View style={styles.featureCard}>
        {FEATURES.map((entry) => (
          <View key={entry} style={styles.featureRow}>
            <View style={styles.bullet} />
            <Text style={styles.featureText}>{entry}</Text>
          </View>
        ))}
      </View>

      <View style={styles.ctaBlock}>
        <Pressable onPress={handleEmail} style={styles.primaryButton}>
          <Text style={styles.primaryLabel}>Continue with email</Text>
        </Pressable>

        <Pressable
          onPress={handleGuest}
          style={[styles.secondaryButton, loadingGuest && { opacity: 0.6 }]}
        >
          <Text style={styles.secondaryLabel}>
            {loadingGuest ? "Preparing your space…" : "Browse as guest"}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => router.replace("/auth/login")}
          style={{ alignItems: "center", marginTop: 8 }}
        >
          <Text style={{ color: "#777", fontSize: 13 }}>
            Already have an account?
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#040305",
    padding: 24,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    overflow: "hidden",
  },
  orb: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    opacity: 0.5,
  },
  orbTop: {
    top: -60,
    right: -40,
    backgroundColor: "#8A2BE2",
    shadowColor: "#8A2BE2",
    shadowOpacity: 0.4,
    shadowRadius: 40,
  },
  orbBottom: {
    bottom: -80,
    left: -40,
    backgroundColor: "#5312C4",
    shadowColor: "#5312C4",
    shadowOpacity: 0.4,
    shadowRadius: 50,
  },
  heroBlock: {
    marginTop: 20,
  },
  kicker: { color: "#BC8CFF", fontSize: 13, letterSpacing: 2 },
  title: {
    color: "#fff",
    fontSize: 34,
    fontWeight: "900",
    marginTop: 10,
    lineHeight: 40,
  },
  subtitle: {
    color: "#AAA",
    fontSize: 15,
    marginTop: 14,
    lineHeight: 22,
  },
  featureCard: {
    marginTop: 30,
    backgroundColor: "#0B0B0F",
    padding: 18,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#1b1b23",
    gap: 12,
  },
  featureRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  bullet: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "#8A2BE2",
  },
  featureText: { color: "#E7E7F1", fontSize: 14, flex: 1 },
  ctaBlock: { marginTop: "auto", gap: 14 },
  primaryButton: {
    backgroundColor: "#8A2BE2",
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
  },
  primaryLabel: { color: "#fff", fontSize: 16, fontWeight: "700" },
  secondaryButton: {
    backgroundColor: "#101016",
    paddingVertical: 16,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#262634",
    alignItems: "center",
  },
  secondaryLabel: { color: "#fff", fontSize: 16, fontWeight: "600" },
});
