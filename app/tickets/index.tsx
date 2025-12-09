import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../context/AuthProvider";
import { fetchUserTickets } from "../../tickets/api";
import { TicketPurchase } from "../../tickets/types";

const COLORS = {
  bg: "#050505",
  text: "#F5F5F5",
  muted: "#A1A1AA",
  card: "#171717",
  border: "#262626",
  accent: "#8A2BE2",
};

export default function TicketsScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [tickets, setTickets] = useState<TicketPurchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadTickets = useCallback(
    async (showSpinner = true) => {
      if (!user) {
        setLoading(false);
        setTickets([]);
        return;
      }
      if (showSpinner) setLoading(true);
      try {
        const data = await fetchUserTickets(user.uid);
        setTickets(data);
      } finally {
        if (showSpinner) setLoading(false);
        setRefreshing(false);
      }
    },
    [user]
  );

  useEffect(() => {
    loadTickets(true);
  }, [loadTickets]);

  const onRefresh = () => {
    if (!user) return;
    setRefreshing(true);
    loadTickets(false);
  };

  if (!user) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Tickets</Text>
        </View>
        <View style={styles.center}>
          <Text style={styles.title}>Connecte-toi</Text>
          <Text style={styles.muted}>
            Tes réservations sécurisées apparaîtront ici dès que tu auras créé un compte.
          </Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => router.push("/auth/login")}
          >
            <Text style={styles.primaryText}>Se connecter</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Mes tickets</Text>
        <Pressable onPress={onRefresh}>
          <Ionicons name="refresh-outline" color={COLORS.text} size={20} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        refreshControl={
          <RefreshControl
            tintColor="#fff"
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        }
      >
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={COLORS.text} />
            <Text style={styles.muted}>Chargement…</Text>
          </View>
        ) : tickets.length === 0 ? (
          <View style={styles.center}>
            <Text style={styles.title}>Pas encore de ticket</Text>
            <Text style={styles.muted}>
              Ajoute une prévente depuis la fiche d'un club partenaire pour la retrouver ici.
            </Text>
          </View>
        ) : (
          tickets.map((ticket) => (
            <Pressable
              key={ticket.id}
              style={styles.ticketCard}
              onPress={() =>
                router.push({
                  pathname: "/tickets/success",
                  params: { ticketId: ticket.id },
                })
              }
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.clubName}>{ticket.clubName}</Text>
                  <Text style={styles.offerTitle}>{ticket.offerTitle}</Text>
                </View>
                <Text style={styles.price}>
                  {(ticket.price / 100).toFixed(2)} {ticket.currency.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.meta}>
                {new Date(ticket.purchasedAt).toLocaleDateString()}
              </Text>
              <View style={styles.statusRow}>
                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>{ticket.status}</Text>
                </View>
                <Text style={styles.link}>Afficher le QR →</Text>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "900",
  },
  center: {
    padding: 20,
    alignItems: "center",
    gap: 10,
  },
  title: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: "800",
  },
  muted: {
    color: COLORS.muted,
    textAlign: "center",
  },
  primaryButton: {
    marginTop: 10,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 999,
  },
  primaryText: {
    color: "#fff",
    fontWeight: "700",
  },
  ticketCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  clubName: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  offerTitle: {
    color: COLORS.muted,
    marginTop: 2,
  },
  price: {
    color: COLORS.accent,
    fontWeight: "800",
    marginLeft: 12,
  },
  meta: {
    color: COLORS.muted,
    marginTop: 8,
  },
  statusRow: {
    marginTop: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statusPill: {
    backgroundColor: "#1f1f1f",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  statusText: {
    color: COLORS.text,
    fontWeight: "600",
    textTransform: "capitalize",
  },
  link: {
    color: COLORS.text,
    fontWeight: "600",
  },
});
