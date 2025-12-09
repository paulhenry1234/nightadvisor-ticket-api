import React from "react";
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from "react-native";

type Props = {
  slotId: string;
  style?: StyleProp<ViewStyle>;
};

export function NativeAdCard({ slotId, style }: Props) {
  return (
    <View style={[styles.card, style]}>
      <Text style={styles.badge}>Sponsored</Text>

      <Text style={styles.title}>
        VIP nights curated for {slotId.replace(/[_-]/g, " ")}
      </Text>
      <Text style={styles.subtitle}>
        Book trending clubs, discover bottle service and get instant perks.
      </Text>

      <View style={styles.row}>
        <View style={styles.logoStub}>
          <Text style={styles.logoText}>NA</Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.offerTitle}>NightAdvisor Partners</Text>
          <Text style={styles.offerSubtitle}>
            Limited guestlist spots updated nightly.
          </Text>
        </View>
      </View>

      <Pressable style={styles.ctaButton}>
        <Text style={styles.ctaText}>See offers</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    backgroundColor: "#222222",
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#333333",
    gap: 8,
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#373737",
    color: "#C5CBD4",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  title: {
    color: "#F5F5F5",
    fontWeight: "800",
    fontSize: 14,
    lineHeight: 20,
  },
  subtitle: {
    color: "#B3BAC7",
    fontSize: 12,
    lineHeight: 18,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  logoStub: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#8A2BE2",
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: {
    color: "#000",
    fontWeight: "900",
    letterSpacing: 1,
  },
  offerTitle: {
    color: "#F5F5F5",
    fontWeight: "700",
  },
  offerSubtitle: {
    color: "#9CA3AF",
    fontSize: 11,
    marginTop: 2,
  },
  ctaButton: {
    marginTop: 6,
    backgroundColor: "#8A2BE2",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  ctaText: {
    color: "#fff",
    fontWeight: "700",
    fontSize: 13,
  },
});
