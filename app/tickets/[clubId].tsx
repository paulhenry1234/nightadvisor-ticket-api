import { Ionicons } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../context/AuthProvider";
import {
  createCheckoutSession,
  fetchTicketOffers,
  getScanUrl,
} from "../../tickets/api";
import { TicketOffer } from "../../tickets/types";

const COLORS = {
  bg: "#0F0F0F",
  text: "#F5F5F5",
  textMuted: "#9CA3AF",
  card: "#1C1C1C",
  border: "#2f2f2f",
  accent: "#8A2BE2",
};

const formatPrice = (amount: number, currency: string) => {
  if (amount <= 0) return "Gratuit";
  const formatted = (amount / 100).toFixed(2);
  const suffix = currency.toLowerCase() === "eur" ? "€" : currency.toUpperCase();
  return `${formatted} ${suffix}`;
};

export default function ClubTicketScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const clubId =
    typeof params.clubId === "string" ? params.clubId : params.clubId?.[0] || "";
  const clubName =
    typeof params.clubName === "string"
      ? params.clubName
      : params.clubName?.[0] || "Tickets";
  const clubCity =
    typeof params.city === "string" ? params.city : params.city?.[0] || "";
  const hero =
    typeof params.previewImage === "string"
      ? params.previewImage
      : params.previewImage?.[0] ||
        "https://images.unsplash.com/photo-1519671282429-b44660ead0a7?q=80&w=1200&auto=format&fit=crop";

  const [offers, setOffers] = useState<TicketOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [buyingId, setBuyingId] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        const data = await fetchTicketOffers(clubId);
        if (!mounted) return;
        setOffers(data);
      } catch (err) {
        Alert.alert("NightAdvisor", "Impossible de charger les offres.");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [clubId]);

  const infoText = useMemo(() => {
    if (!offers.length) return "Ajoute ce club dans NightAdvisor pour vendre des préventes et coupe-file.";
    return "Réservation sécurisée via Stripe. Les clubs scannent ton QR code généré automatiquement.";
  }, [offers.length]);

  const startCheckout = async (offer: TicketOffer) => {
    if (!user) {
      Alert.alert(
        "NightAdvisor",
        "Connecte-toi pour réserver des tickets."
      );
      return;
    }

    setBuyingId(offer.id);
    try {
      const successUrl = Linking.createURL("/tickets/success");
      const cancelUrl = Linking.createURL("/tickets/cancel");
      const session = await createCheckoutSession({
        clubId,
        clubName,
        offerId: offer.id,
        offerTitle: offer.title,
        price: offer.price,
        currency: offer.currency,
        userId: user.uid,
        userEmail: user.email,
        successUrl,
        cancelUrl,
      });

      if (!session.checkoutUrl) {
        router.replace({
          pathname: "/tickets/success",
          params: { ticketId: session.ticketId },
        });
        return;
      }

      const result = await WebBrowser.openBrowserAsync(session.checkoutUrl);
      if (result.type === "cancel") {
        Alert.alert(
          "NightAdvisor",
          "Paiement interrompu. Tu peux réessayer à tout moment."
        );
      } else if (result.type === "dismiss") {
        Alert.alert(
          "NightAdvisor",
          "Tu es revenu au parcours. Termine ton paiement depuis le navigateur."
        );
      }
    } catch (err) {
      Alert.alert(
        "NightAdvisor",
        err instanceof Error ? err.message : "Erreur lors du paiement."
      );
    } finally {
      setBuyingId(null);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {clubName}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 60 }}
        showsVerticalScrollIndicator={false}
      >
        <Image source={{ uri: hero }} style={styles.hero} />
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          <Text style={styles.clubName}>{clubName}</Text>
          {clubCity ? (
            <Text style={styles.clubCity}>{clubCity}</Text>
          ) : null}

          <View style={styles.infoCard}>
            <Ionicons
              name="lock-closed-outline"
              color={COLORS.accent}
              size={20}
              style={{ marginRight: 10 }}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.infoText}>{infoText}</Text>
              <Text style={styles.scanText}>
                Lien de scan pour les clubs : {getScanUrl().replace("https://", "")}
              </Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator color={COLORS.textMuted} />
              <Text style={styles.loadingText}>
                Chargement des offres…
              </Text>
            </View>
          ) : offers.length === 0 ? (
            <View style={styles.loadingBlock}>
              <Text style={styles.loadingText}>
                Pas d'offres disponibles pour le moment.
              </Text>
            </View>
          ) : (
            offers.map((offer) => (
              <View key={offer.id} style={styles.offerCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.offerTitle}>{offer.title}</Text>
                  {offer.subtitle ? (
                    <Text style={styles.offerSubtitle}>
                      {offer.subtitle}
                    </Text>
                  ) : null}
                  {offer.description ? (
                    <Text style={styles.offerDescription}>
                      {offer.description}
                    </Text>
                  ) : null}
                  {offer.benefits?.length ? (
                    <View style={styles.benefitsWrapper}>
                      {offer.benefits.map((benefit) => (
                        <View key={benefit} style={styles.benefitPill}>
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={14}
                            color={COLORS.accent}
                          />
                          <Text style={styles.benefitText}>
                            {benefit}
                          </Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>

                <View style={styles.offerFooter}>
                  <Text style={styles.price}>
                    {formatPrice(offer.price, offer.currency)}
                  </Text>
                  <Pressable
                    style={[
                      styles.buyButton,
                      buyingId === offer.id && { opacity: 0.6 },
                    ]}
                    disabled={buyingId === offer.id}
                    onPress={() => startCheckout(offer)}
                  >
                    <Text style={styles.buyButtonText}>
                      {offer.price > 0 ? "Acheter" : "Réserver"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>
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
    flex: 1,
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    marginHorizontal: 10,
  },
  hero: {
    width: "100%",
    height: 220,
    backgroundColor: COLORS.card,
  },
  clubName: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: "900",
  },
  clubCity: {
    color: COLORS.textMuted,
    marginTop: 4,
  },
  infoCard: {
    flexDirection: "row",
    padding: 14,
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    marginTop: 14,
  },
  infoText: {
    color: COLORS.text,
    fontWeight: "600",
  },
  scanText: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 6,
  },
  loadingBlock: {
    paddingVertical: 32,
    alignItems: "center",
  },
  loadingText: {
    color: COLORS.textMuted,
    marginTop: 8,
  },
  offerCard: {
    backgroundColor: COLORS.card,
    padding: 16,
    borderRadius: 22,
    marginTop: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  offerTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: "800",
  },
  offerSubtitle: {
    color: COLORS.textMuted,
    marginTop: 2,
  },
  offerDescription: {
    color: COLORS.text,
    marginTop: 8,
  },
  benefitsWrapper: {
    marginTop: 14,
  },
  benefitPill: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 6,
  },
  benefitText: {
    color: COLORS.textMuted,
    marginLeft: 6,
  },
  offerFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 18,
  },
  price: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "900",
  },
  buyButton: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: COLORS.accent,
  },
  buyButtonText: {
    color: "#fff",
    fontWeight: "700",
  },
});
