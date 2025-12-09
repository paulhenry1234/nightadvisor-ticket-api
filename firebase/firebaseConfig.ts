// firebase/firebaseConfig.ts
import { getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// -------------------------------
// CONFIG
// -------------------------------
const firebaseConfig = {
  apiKey: "AIzaSyCmXdjFvJzIjnOJ7kYAIsje5NEB0iyjkvg",
  authDomain: "cashback-paris.firebaseapp.com",
  projectId: "cashback-paris",
  storageBucket: "cashback-paris.appspot.com",
  messagingSenderId: "548090979201",
  appId: "1:548090979201:web:d5a1ea053ae10d1fe5be80",
  measurementId: "G-FY0TLEEJC8",
};

// -------------------------------
// SINGLE APP INSTANCE
// -------------------------------
const app = getApps().length === 0
  ? initializeApp(firebaseConfig)
  : getApps()[0];

// -------------------------------
// SINGLE AUTH INSTANCE
// -------------------------------
const auth = getAuth(app);

// -------------------------------
export { app, auth };
export const db = getFirestore(app);
export const storage = getStorage(app);
