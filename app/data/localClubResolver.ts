// app/data/localClubResolver.ts
// Centralise local + global club lookup to avoid "club not found"

import allClubsJson from "../../data/clubs/all.json";
import amsterdam from "../../data/clubs/amsterdam.json";
import berlin from "../../data/clubs/berlin.json";
import buenosaires from "../../data/clubs/buenosaires.json";
import dubai from "../../data/clubs/dubai.json";
import ibiza from "../../data/clubs/ibiza.json";
import lisbon from "../../data/clubs/lisbon.json";
import london from "../../data/clubs/london.json";
import losangeles from "../../data/clubs/losangeles.json";
import madrid from "../../data/clubs/madrid.json";
import miami from "../../data/clubs/miami.json";
import milan from "../../data/clubs/milan.json";
import montreal from "../../data/clubs/montreal.json";
import nyc from "../../data/clubs/nyc.json";
import paris from "../../data/clubs/paris.json";
import rome from "../../data/clubs/rome.json";
import seoul from "../../data/clubs/seoul.json";
import singapore from "../../data/clubs/singapore.json";
import tokyo from "../../data/clubs/tokyo.json";

export type LocalClubDetails = {
  tags?: string[];
  hours?: string;
  estimatedPrice?: string;
  ambiance?: string;
  highlightReview?: string;
  averageAttendance?: string;
};

export type LocalClubRecord = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  user_ratings_total?: number;
  city: string;
  cityKey: string;
  tags?: any;
  website?: string;
  details?: LocalClubDetails;
  source: "curated" | "global";
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export const slugifyCity = (value: string | undefined | null): string => {
  const base = normalize(value || "city")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || "city";
};

const normalizeClubDetails = (value: any): LocalClubDetails | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const details: LocalClubDetails = {};

  if (Array.isArray(value.tags)) {
    const tags = value.tags
      .map((tag: any) => (typeof tag === "string" ? tag.trim() : ""))
      .filter((tag: string) => tag.length > 0);
    if (tags.length > 0) details.tags = tags;
  }
  if (typeof value.hours === "string" && value.hours.trim().length > 0)
    details.hours = value.hours.trim();
  if (
    typeof value.estimatedPrice === "string" &&
    value.estimatedPrice.trim().length > 0
  )
    details.estimatedPrice = value.estimatedPrice.trim();
  if (typeof value.ambiance === "string" && value.ambiance.trim().length > 0)
    details.ambiance = value.ambiance.trim();
  if (
    typeof value.highlightReview === "string" &&
    value.highlightReview.trim().length > 0
  )
    details.highlightReview = value.highlightReview.trim();
  if (
    typeof value.averageAttendance === "string" &&
    value.averageAttendance.trim().length > 0
  )
    details.averageAttendance = value.averageAttendance.trim();

  return Object.keys(details).length > 0 ? details : undefined;
};

const CITY_LABELS: Record<string, string> = {
  paris: "Paris",
  berlin: "Berlin",
  london: "London",
  ibiza: "Ibiza",
  amsterdam: "Amsterdam",
  nyc: "New York",
  buenosaires: "Buenos Aires",
  singapore: "Singapore",
  seoul: "Seoul",
  tokyo: "Tokyo",
  losangeles: "Los Angeles",
  miami: "Miami",
  montreal: "Montreal",
  milan: "Milan",
  lisbon: "Lisbon",
  madrid: "Madrid",
  dubai: "Dubai",
  rome: "Rome",
};

const CURATED_SOURCES: Record<string, any> = {
  paris,
  berlin,
  london,
  ibiza,
  amsterdam,
  nyc,
  buenosaires,
  singapore,
  seoul,
  tokyo,
  losangeles,
  miami,
  montreal,
  milan,
  lisbon,
  madrid,
  dubai,
  rome,
};

const mapCity = (json: any, city: string, cityKey: string): LocalClubRecord[] => {
  const clubs = Array.isArray(json?.clubs) ? json.clubs : [];
  return clubs
    .map((club: any) => {
      if (!club || typeof club.id !== "string") return null;
      return {
        id: club.id,
        name: club.name || "Club",
        address: club.address || "",
        lat: typeof club.lat === "number" ? club.lat : 0,
        lng: typeof club.lng === "number" ? club.lng : 0,
        rating:
          typeof club.rating === "number" ? club.rating : undefined,
        user_ratings_total:
          typeof club.user_ratings_total === "number"
            ? club.user_ratings_total
            : undefined,
        city,
        cityKey,
        tags: club.tags,
        website: typeof club.website === "string" ? club.website : undefined,
        details: normalizeClubDetails(club.details),
        source: "curated" as const,
      };
    })
    .filter(Boolean) as LocalClubRecord[];
};

const extractCityFromAddress = (address?: string) => {
  if (!address) return "Club";
  const [first] = address.split(",");
  return first?.trim() || address.trim();
};

const transformGlobalPlace = (place: any): LocalClubRecord | null => {
  if (!place || typeof place !== "object") return null;
  const id =
    place.id ||
    place.placeId ||
    place.place_id ||
    place.google_place_id ||
    place.googlePlaceId;
  if (!id || typeof id !== "string") return null;

  const location = place.location || {};
  const lat =
    typeof location.latitude === "number"
      ? location.latitude
      : typeof place.lat === "number"
      ? place.lat
      : null;
  const lng =
    typeof location.longitude === "number"
      ? location.longitude
      : typeof place.lng === "number"
      ? place.lng
      : null;
  if (lat === null || lng === null) return null;

  const name =
    (place.displayName && place.displayName.text) ||
    place.name ||
    place.shortFormattedAddress ||
    "Club";
  const address =
    place.formattedAddress ||
    place.shortFormattedAddress ||
    place.address ||
    "";

  const city = extractCityFromAddress(
    place.shortFormattedAddress || place.city || place.formattedAddress
  );

  return {
    id,
    name,
    address,
    lat,
    lng,
    rating: typeof place.rating === "number" ? place.rating : undefined,
    user_ratings_total:
      typeof place.userRatingCount === "number"
        ? place.userRatingCount
        : place.user_ratings_total,
    city,
    cityKey: slugifyCity(city),
    tags: place.tags,
    website: typeof place.websiteUri === "string" ? place.websiteUri : undefined,
    details: normalizeClubDetails(place.details),
    source: "global",
  };
};

const curatedEntries = Object.entries(CURATED_SOURCES).reduce<
  Record<string, LocalClubRecord[]>
>((acc, [slug, json]) => {
  acc[slug] = mapCity(json, CITY_LABELS[slug] || slug, slug);
  return acc;
}, {});

const globalEntries: LocalClubRecord[] = Array.isArray(allClubsJson)
  ? (allClubsJson
      .map((place: any) => transformGlobalPlace(place))
      .filter(Boolean) as LocalClubRecord[])
  : [];

const CLUB_MAP = new Map<string, LocalClubRecord>();

Object.values(curatedEntries).forEach((cityClubs) => {
  cityClubs.forEach((club) => {
    if (!CLUB_MAP.has(club.id)) CLUB_MAP.set(club.id, club);
  });
});

globalEntries.forEach((club) => {
  if (!CLUB_MAP.has(club.id)) {
    CLUB_MAP.set(club.id, club);
  }
});

export const CURATED_CITY_CLUBS = curatedEntries;
export const GLOBAL_CLUBS = globalEntries;
export const ALL_LOCAL_CLUBS: LocalClubRecord[] = Array.from(CLUB_MAP.values());

export const findLocalClubById = (id?: string | null) => {
  if (!id) return null;
  return CLUB_MAP.get(id) || null;
};

export const LOCAL_CLUB_MAP = CLUB_MAP;
