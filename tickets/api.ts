import Constants from "expo-constants";
import { buildSampleOffers, buildSampleTicket } from "./mockData";
import { persistTicket, readCachedTickets } from "./storage";
import {
  CheckoutSessionPayload,
  CheckoutSessionResponse,
  TicketOffer,
  TicketPurchase,
} from "./types";

const extra =
  (Constants.expoConfig?.extra as Record<string, unknown>) ||
  ((Constants as any).manifest?.extra as Record<string, unknown>) ||
  {};

const API_BASE =
  (extra?.ticketsApiBase as string) ||
  process.env.EXPO_PUBLIC_TICKETS_API ||
  "";

const SCAN_URL =
  (extra?.qrValidationUrl as string) ||
  process.env.EXPO_PUBLIC_QR_VALIDATION_URL ||
  "https://nightadvisor.app/scan";

const fetchJson = async <T>(
  input: RequestInfo,
  init?: RequestInit
): Promise<T> => {
  const res = await fetch(input, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || "Tickets API error");
  }
  return res.json() as Promise<T>;
};

export const getTicketsApiBase = () => API_BASE;
export const getScanUrl = (ticketId?: string) =>
  ticketId ? `${SCAN_URL}?ticketId=${encodeURIComponent(ticketId)}` : SCAN_URL;

export const fetchTicketOffers = async (
  clubId: string
): Promise<TicketOffer[]> => {
  if (!clubId) return [];
  if (!API_BASE) {
    return buildSampleOffers(clubId);
  }

  try {
    return await fetchJson<TicketOffer[]>(
      `${API_BASE}/clubs/${clubId}/offers`
    );
  } catch (err) {
    console.log("fetchTicketOffers error", err);
    return buildSampleOffers(clubId);
  }
};

export const fetchUserTickets = async (
  userId: string
): Promise<TicketPurchase[]> => {
  if (!userId) return [];
  if (!API_BASE) {
    return readCachedTickets(userId);
  }

  try {
    return await fetchJson<TicketPurchase[]>(
      `${API_BASE}/users/${userId}/tickets`
    );
  } catch (err) {
    console.log("fetchUserTickets error", err);
    return readCachedTickets(userId);
  }
};

export const fetchTicketById = async (
  ticketId: string,
  userId?: string
): Promise<TicketPurchase | null> => {
  if (!ticketId) return null;
  if (!API_BASE && userId) {
    const cached = await readCachedTickets(userId);
    return cached.find((t) => t.id === ticketId) ?? null;
  }

  if (!API_BASE) return null;

  try {
    return await fetchJson<TicketPurchase>(
      `${API_BASE}/tickets/${ticketId}`
    );
  } catch (err) {
    console.log("fetchTicketById error", err);
    return null;
  }
};

export const createCheckoutSession = async (
  payload: CheckoutSessionPayload
): Promise<CheckoutSessionResponse> => {
  if (!payload.userId) {
    throw new Error("User not authenticated");
  }

  if (!API_BASE) {
    const mocked = buildSampleTicket(payload.clubId, payload.clubName);
    await persistTicket(payload.userId, mocked);
    return {
      ticketId: mocked.id,
      checkoutUrl: null,
      status: "simulated",
    };
  }

  return fetchJson<CheckoutSessionResponse>(
    `${API_BASE}/checkout-sessions`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }
  );
};
