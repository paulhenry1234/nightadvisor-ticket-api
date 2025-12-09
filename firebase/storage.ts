// firebase/storage.ts
import * as FileSystem from "expo-file-system/legacy";
import { signInAnonymously } from "firebase/auth";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from "firebase/storage";
import { auth, storage } from "./firebaseConfig";

const MIME_MAP: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  heic: "image/heic",
  heif: "image/heif",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4v: "video/x-m4v",
  avi: "video/x-msvideo",
  webm: "video/webm",
};

const BASE64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_LOOKUP = (() => {
  const lookup = new Uint8Array(256);
  lookup.fill(255);
  for (let i = 0; i < BASE64_CHARS.length; i++) {
    lookup[BASE64_CHARS.charCodeAt(i)] = i;
  }
  lookup["=".charCodeAt(0)] = 0;
  return lookup;
})();

function getMimeType(uri: string) {
  const ext = uri
    .split(".")
    .pop()
    ?.toLowerCase()
    .split("?")[0];
  if (ext && MIME_MAP[ext]) return MIME_MAP[ext];
  return "image/jpeg";
}

async function ensureAnonUser() {
  let current = auth.currentUser;
  if (current) return current;
  try {
    const cred = await signInAnonymously(auth);
    return cred.user ?? auth.currentUser;
  } catch (e) {
    console.log("Anonymous auth error:", e);
    return auth.currentUser;
  }
}

function base64ToUint8Array(base64: string) {
  const cleaned = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const padding =
    cleaned.endsWith("==") ? 2 : cleaned.endsWith("=") ? 1 : 0;
  const length = cleaned.length;
  const outputLength = (length * 3) / 4 - padding;
  const bytes = new Uint8Array(outputLength);
  let buffer = 0;
  let bits = 0;
  let index = 0;

  for (let i = 0; i < length; i++) {
    const char = cleaned.charCodeAt(i);
    if (char === 61) {
      break;
    }
    const value = BASE64_LOOKUP[char];
    if (value === 255) {
      continue;
    }
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index++] = (buffer >> bits) & 0xff;
    }
  }

  return bytes;
}

async function readUriAsBytes(uri: string): Promise<Uint8Array> {
  if (uri.startsWith("data:")) {
    const base64 = uri.split(",")[1] ?? "";
    return base64ToUint8Array(base64);
  }

  try {
    const response = await fetch(uri);
    if (!response.ok) {
      throw new Error(
        `Unable to download media (${response.status} ${response.statusText})`
      );
    }
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  } catch (err) {
    if (uri.startsWith("http")) {
      throw err;
    }
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.BASE64,
    });
    return base64ToUint8Array(base64);
  }
}

type MediaUploadSource = {
  uri: string;
  base64?: string | null;
};

type MediaSource = string | MediaUploadSource;

function normalizeSource(source: MediaSource): MediaUploadSource {
  return typeof source === "string" ? { uri: source } : source;
}

async function resolveSourceBytes(
  source: MediaUploadSource
): Promise<Uint8Array> {
  if (source.base64) {
    return base64ToUint8Array(source.base64);
  }
  return readUriAsBytes(source.uri);
}

async function uploadViaSdk(path: string, source: MediaUploadSource): Promise<string> {
  await ensureAnonUser();
  const fileBytes = await resolveSourceBytes(source);
  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, fileBytes, {
    contentType: getMimeType(source.uri),
  });
  return getDownloadURL(storageRef);
}

/* ============================================================================
   UPLOAD POST MEDIA
============================================================================ */

export async function uploadPostMedia(
  uid: string,
  source: MediaSource
): Promise<string> {
  const normalized = normalizeSource(source);
  const ext =
    normalized.uri.split(".").pop()?.split("?")[0]?.toLowerCase() ??
    "jpg";
  const path = `posts/${uid}/${Date.now()}.${ext}`;
  return uploadViaSdk(path, normalized);
}

/* ============================================================================
   UPLOAD AVATAR
============================================================================ */

export async function uploadUserAvatar(
  uid: string,
  source: MediaSource
): Promise<string> {
  const normalized = normalizeSource(source);
  const path = `avatars/${uid}.jpg`;
  return uploadViaSdk(path, normalized);
}

export async function deleteUserAvatar(uid: string) {
  const fileRef = ref(storage, `avatars/${uid}.jpg`);
  try {
    await deleteObject(fileRef);
  } catch (e) {}
}
