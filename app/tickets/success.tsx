import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../context/AuthProvider";
import { fetchTicketById, getScanUrl } from "../../tickets/api";
import { TicketPurchase } from "../../tickets/types";

const COLORS = {
  bg: "#050505",
  text: "#F5F5F5",
  muted: "#A1A1AA",
  card: "#171717",
  accent: "#8A2BE2",
};

export default function TicketSuccessScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams();
  const ticketId =
    typeof params.ticketId === "string"
      ? params.ticketId
      : params.ticketId?.[0] || "";

  const [ticket, setTicket] = useState<TicketPurchase | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    if (!ticketId) {
      setLoading(false);
      return;
    }
    async function load() {
      try {
        const data = await fetchTicketById(ticketId, user?.uid || undefined);
        if (mounted) {
          setTicket(data);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [ticketId, user?.uid]);

  const qrValue = ticket?.qrCode || ticketId;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(
    qrValue
  )}`;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Confirmation</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 80 }}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color={COLORS.text} />
            <Text style={styles.muted}>Récupération du ticket…</Text>
          </View>
        ) : !ticket ? (
          <View style={styles.loading}>
            <Text style={[styles.muted, { textAlign: "center" }]}>
              Ticket introuvable. Vérifie que ton paiement est validé.
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.title}>Paiement confirmé ✅</Text>
            <Text style={styles.muted}>
              Montre ce QR code à l'entrée. Le club pourra vérifier l'authenticité via {getScanUrl()}.
            </Text>

            <View style={styles.qrWrapper}>
              <Image
                source={{ uri: qrUrl }}
                style={styles.qr}
                resizeMode="contain"
              />
              <Text style={styles.ticketCode}>{qrValue}</Text>
            </View>

            <View style={styles.ticketCard}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={styles.clubName}>{ticket.clubName}</Text>
                <Text style={styles.price}>
                  {(ticket.price / 100).toFixed(2)}{" "}
                  {ticket.currency.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.offerTitle}>{ticket.offerTitle}</Text>
              <Text style={styles.meta}>
                Achat le{" "}
                {new Date(ticket.purchasedAt).toLocaleDateString(undefined, {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })}
              </Text>
              {ticket.eventDate ? (
                <Text style={styles.meta}>
                  Valable le{" "}
                  {new Date(ticket.eventDate).toLocaleDateString(undefined, {
                    day: "2-digit",
                    month: "short",
                  })}
                </Text>
              ) : null}
              <Text style={styles.meta}>Statut : {ticket.status}</Text>
            </View>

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
          </>
        )}
      </ScrollView>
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
  loading: {
    alignItems: "center",
    marginTop: 40,
  },
  muted: {
    color: COLORS.muted,
    marginTop: 8,
  },
  title: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 8,
  },
  qrWrapper: {
    marginTop: 24,
    alignItems: "center",
    backgroundColor: COLORS.card,
    padding: 16,
    borderRadius: 24,
  },
  qr: {
    width: 220,
    height: 220,
  },
  ticketCode: {
    color: COLORS.muted,
    marginTop: 12,
    fontSize: 12,
    letterSpacing: 1,
  },
  ticketCard: {
    marginTop: 24,
    backgroundColor: COLORS.card,
    padding: 18,
    borderRadius: 22,
  },
  clubName: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  offerTitle: {
    color: COLORS.text,
    fontSize: 16,
    marginTop: 6,
  },
  price: {
    color: COLORS.accent,
    fontWeight: "800",
    fontSize: 16,
  },
  meta: {
    color: COLORS.muted,
    marginTop: 4,
  },
  primaryButton: {
    marginTop: 28,
    backgroundColor: COLORS.accent,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  primaryText: {
    color: COLORS.text,
    fontWeight: "700",
    fontSize: 16,
  },
  secondaryButton: {
    marginTop: 14,
    borderColor: COLORS.card,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  secondaryText: {
    color: COLORS.text,
    fontWeight: "600",
  },
});
