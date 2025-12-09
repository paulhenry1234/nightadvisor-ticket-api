import { TicketOffer, TicketPurchase } from "./types";

const BASE_OFFERS: Omit<TicketOffer, "clubId">[] = [
  {
    id: "presale",
    title: "Prévente standard",
    subtitle: "Entrée garantie avant 1h",
    description:
      "Évite la queue et économise 5€ par rapport au tarif porte.",
    price: 1800,
    currency: "eur",
    benefits: [
      "Accès garanti",
      "1 boisson soft incluse",
      "Support prioritaire",
    ],
    delivery: "qr",
  },
  {
    id: "fastline",
    title: "Coupe-file + drink",
    subtitle: "Idéal pour les soirées chargées",
    description:
      "Arrive quand tu veux, on t'ouvre une ligne dédiée.",
    price: 2500,
    currency: "eur",
    benefits: ["Accès VIP", "1 cocktail", "QR vérifiable"],
    delivery: "qr",
  },
  {
    id: "guest",
    title: "Guestlist avant 1h",
    subtitle: "Entrée gratuite avant 1h",
    price: 0,
    currency: "eur",
    benefits: [
      "Nom partagé avec le club",
      "QR code de confirmation",
    ],
    delivery: "list",
  },
];

export const buildSampleOffers = (
  clubId: string
): TicketOffer[] =>
  BASE_OFFERS.map((offer, idx) => ({
    ...offer,
    id: `${clubId}-${offer.id}-${idx}`,
    clubId,
  }));

export const buildSampleTicket = (
  clubId: string,
  clubName: string
): TicketPurchase => {
  const iso = new Date().toISOString();
  return {
    id: `${clubId}-sample-${Date.now()}`,
    clubId,
    clubName,
    offerId: `${clubId}-presale-0`,
    offerTitle: "Prévente standard",
    price: 1800,
    currency: "eur",
    status: "paid",
    qrCode: `DEMO-${clubId}-${Date.now()}`,
    purchasedAt: iso,
  };
};
