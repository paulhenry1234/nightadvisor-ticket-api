export type TicketOffer = {
  id: string;
  clubId: string;
  title: string;
  subtitle?: string;
  description?: string;
  price: number;
  currency: "eur" | "usd" | string;
  benefits?: string[];
  quantityLeft?: number;
  delivery: "qr" | "list";
  availableFrom?: string;
  availableUntil?: string;
  eventDate?: string;
};

export type CheckoutSessionPayload = {
  clubId: string;
  clubName: string;
  offerId: string;
  offerTitle: string;
  price: number;
  currency: string;
  userId: string;
  userEmail?: string | null;
  successUrl?: string;
  cancelUrl?: string;
};

export type CheckoutSessionResponse = {
  ticketId: string;
  checkoutUrl?: string | null;
  status: "pending" | "paid" | "simulated";
};

export type TicketPurchase = {
  id: string;
  clubId: string;
  clubName: string;
  clubCity?: string;
  offerId: string;
  offerTitle: string;
  price: number;
  currency: string;
  status: "pending" | "paid" | "cancelled";
  qrCode: string;
  eventDate?: string;
  purchasedAt: string;
};
