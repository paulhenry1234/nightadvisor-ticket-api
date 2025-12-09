import AsyncStorage from "@react-native-async-storage/async-storage";
import { TicketPurchase } from "./types";

const STORAGE_KEY = "nightadvisor:tickets";

const getKey = (userId: string) => `${STORAGE_KEY}:${userId}`;

export const readCachedTickets = async (
  userId: string
): Promise<TicketPurchase[]> => {
  try {
    const raw = await AsyncStorage.getItem(getKey(userId));
    if (!raw) return [];
    return JSON.parse(raw) as TicketPurchase[];
  } catch (e) {
    console.log("readCachedTickets error", e);
    return [];
  }
};

export const persistTicket = async (
  userId: string,
  ticket: TicketPurchase
) => {
  try {
    const existing = await readCachedTickets(userId);
    const updated = [ticket, ...existing].slice(0, 25);
    await AsyncStorage.setItem(getKey(userId), JSON.stringify(updated));
  } catch (e) {
    console.log("persistTicket error", e);
  }
};
