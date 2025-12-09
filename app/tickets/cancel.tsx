import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";

const COLORS = {
  bg: "#050505",
  text: "#F5F5F5",
  muted: "#A1A1AA",
  accent: "#8A2BE2",
};

export default function TicketCancelScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Paiement annulé</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.body}>
        <Text style={styles.title}>Transaction interrompue</Text>
        <Text style={styles.muted}>
          Tu peux reprendre la réservation depuis la fiche du club à tout moment.
        </Text>
        <Pressable
          style={styles.primaryButton}
          onPress={() => router.replace("/tickets")}
        >
          <Text style={styles.primaryText}>Voir mes tickets</Text>
        </Pressable>
        <Pressable
          style={styles.secondaryButton}
          onPress={() => router.replace("/")}
        >
          <Text style={styles.secondaryText}>Retour aux clubs</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  body: {
    flex: 1,
    padding: 20,
    gap: 16,
  },
  title: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "900",
  },
  muted: {
    color: COLORS.muted,
  },
  primaryButton: {
    marginTop: 12,
    backgroundColor: COLORS.accent,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  primaryText: {
    color: COLORS.text,
    fontWeight: "700",
  },
  secondaryButton: {
    borderRadius: 999,
    borderColor: COLORS.accent,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    alignItems: "center",
  },
  secondaryText: {
    color: COLORS.text,
  },
});
