// firebase/auth.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  signOut,
  User,
  verifyBeforeUpdateEmail,
} from "firebase/auth";

import { auth } from "./firebaseConfig";
import { ensureUserDocument } from "./user";

/* ============================================================================
   MAGIC LINK / OTP PAR EMAIL
   ========================================================================== */

/**
 * Envoie un lien magique (OTP) à l'utilisateur.
 * Aucune password requise, scalable, ultra simple côté UX.
 */
export async function sendMagicLink(email: string) {
  const actionCodeSettings = {
    // Doit être HTTPS (même pour Expo Go !)
    url: "https://nightadvisor.app/auth/finish",
    handleCodeInApp: true,
  };

  await sendSignInLinkToEmail(auth, email, actionCodeSettings);

  // Sauvegarde email pour la fin d'auth
  await AsyncStorage.setItem("na_pending_email", email);

  return true;
}

/**
 * Finalise l'auth via le lien magique.
 */
export async function finishMagicLink(url: string) {
  const email = await AsyncStorage.getItem("na_pending_email");
  if (!email) throw new Error("No email stored");

  if (isSignInWithEmailLink(auth, url)) {
    const result = await signInWithEmailLink(auth, email, url);
    await ensureUserDocument(result.user.uid);
    await AsyncStorage.removeItem("na_pending_email");
    return result.user;
  } else {
    throw new Error("Not a valid magic link");
  }
}

/* ============================================================================
   AUTH LISTENERS
   ========================================================================== */

export function listenAuthChanges(
  callback: (user: User | null) => void
) {
  return onAuthStateChanged(auth, callback);
}

/* ============================================================================
   LOGOUT
   ========================================================================== */
export async function logout() {
  await signOut(auth);
}

/* ============================================================================
   EMAIL / PASSWORD UTILITIES
   ========================================================================== */

export async function sendPasswordResetLink(targetEmail?: string) {
  const email =
    targetEmail?.trim().toLowerCase() || auth.currentUser?.email || "";
  if (!email) {
    throw new Error("EMAIL_REQUIRED");
  }
  await sendPasswordResetEmail(auth, email);
}

export async function resendVerificationEmail() {
  if (!auth.currentUser) {
    throw new Error("AUTH_REQUIRED");
  }
  await sendEmailVerification(auth.currentUser);
}

export async function requestEmailChange(newEmail: string) {
  if (!auth.currentUser) {
    throw new Error("AUTH_REQUIRED");
  }
  const email = newEmail.trim().toLowerCase();
  if (!email) {
    throw new Error("EMAIL_REQUIRED");
  }
  await verifyBeforeUpdateEmail(auth.currentUser, email);
}
