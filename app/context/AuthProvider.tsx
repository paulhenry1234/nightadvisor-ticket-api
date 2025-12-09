import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInAnonymously,
  signInWithEmailAndPassword,
  type User as FirebaseUser,
} from "firebase/auth";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Alert } from "react-native";
import { auth } from "../../firebase/firebaseConfig";
import {
  ensureUserDocument,
  isUsernameAvailable,
  normalizeUsername,
} from "../../firebase/user";

type AuthContextValue = {
  user: FirebaseUser | null;
  initializing: boolean;
  continueAsGuest(): Promise<FirebaseUser | null>;
  signIn(email: string, password: string): Promise<void>;
  signUp(data: SignUpPayload): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

type SignUpPayload = {
  email: string;
  password: string;
  username: string;
  firstName: string;
  lastName: string;
  birthDate: string;
};

const formatName = (value: string) =>
  value
    .trim()
    .split(/\s+/)
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<FirebaseUser | null>(auth.currentUser);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setInitializing(false);
    });
    return () => unsub();
  }, []);

  const signIn = useCallback(async (rawEmail: string, password: string) => {
    const email = rawEmail.trim().toLowerCase();
    if (!email || password.length < 6) {
      throw new Error("Invalid credentials");
    }
    const cred = await signInWithEmailAndPassword(auth, email, password);
    if (!cred.user.emailVerified) {
      try {
        await sendEmailVerification(cred.user);
      } catch (e) {
        console.log("send verification error (sign-in)", e);
      }
    }
    await ensureUserDocument(cred.user.uid);
  }, []);

  const signUp = useCallback(async (payload: SignUpPayload) => {
    const email = payload.email.trim().toLowerCase();
    const firstName = formatName(payload.firstName);
    const lastName = formatName(payload.lastName);
    const birthDate = payload.birthDate.trim();
    const username = normalizeUsername(payload.username);

    if (!email || payload.password.length < 6) {
      throw new Error("Invalid credentials");
    }
    if (!firstName || !lastName) {
      throw new Error("NAME_REQUIRED");
    }
    if (!birthDate) {
      throw new Error("BIRTHDATE_REQUIRED");
    }
    if (!username) {
      throw new Error("USERNAME_INVALID");
    }
    const usernameFree = await isUsernameAvailable(username);
    if (!usernameFree) {
      throw new Error("USERNAME_TAKEN");
    }

    const cred = await createUserWithEmailAndPassword(
      auth,
      email,
      payload.password
    );
    const display = `${firstName} ${lastName}`.trim();
    await ensureUserDocument(cred.user.uid, {
      username,
      display: display || username,
      firstName,
      lastName,
      birthDate,
    });
    try {
      await sendEmailVerification(cred.user);
    } catch (e) {
      console.log("send verification error", e);
    }
  }, []);

  const continueAsGuest = useCallback(async () => {
    try {
      const result = await signInAnonymously(auth);
      if (result.user) {
        await ensureUserDocument(result.user.uid);
      }
      return result.user;
    } catch (e) {
      Alert.alert(
        "NightAdvisor",
        "Unable to continue as guest. Please try again."
      );
      return null;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      initializing,
      signIn,
      signUp,
      continueAsGuest,
    }),
    [
      user,
      initializing,
      signIn,
      signUp,
      continueAsGuest,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
};
