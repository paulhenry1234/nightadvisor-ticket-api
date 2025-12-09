// app/auth/login.tsx
import { FirebaseError } from "firebase/app";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useAuth } from "../context/AuthProvider";
import {
  generateUsernameSuggestions,
  isUsernameAvailable,
  normalizeUsername,
} from "../../firebase/user";

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [username, setUsername] = useState("");
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [loading, setLoading] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);
  const { signIn, signUp, user } = useAuth();
  const skipAutoRedirectRef = useRef(false);

  useEffect(() => {
    if (!user || skipAutoRedirectRef.current) return;
    router.replace("/(tabs)");
  }, [user, router]);

  const title = useMemo(
    () =>
      mode === "signIn" ? "Log in to NightAdvisor" : "Create your NightAdvisor account",
    [mode]
  );

  const helper = useMemo(
    () =>
      mode === "signIn"
        ? "Enter your credentials to continue."
        : "Tell us who you are so we can set up your profile.",
    [mode]
  );

  const normalizedUsername = useMemo(
    () => normalizeUsername(username),
    [username]
  );

  useEffect(() => {
    if (mode !== "signUp") return;
    if (!normalizedUsername || normalizedUsername.length < 3) {
      setUsernameStatus("idle");
      setUsernameSuggestions([]);
      return;
    }
    setUsernameStatus("checking");
    const timeout = setTimeout(() => {
      isUsernameAvailable(normalizedUsername)
        .then((available) => {
          if (available) {
            setUsernameStatus("available");
            setUsernameSuggestions([]);
          } else {
            setUsernameStatus("taken");
            generateUsernameSuggestions(normalizedUsername).then(
              setUsernameSuggestions
            );
          }
        })
        .catch(() => setUsernameStatus("idle"));
    }, 450);
    return () => clearTimeout(timeout);
  }, [normalizedUsername, mode]);

  const handleSubmit = async () => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !trimmed.includes("@")) {
      Alert.alert("NightAdvisor", "Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      Alert.alert("NightAdvisor", "Password must contain at least 6 characters.");
      return;
    }
    try {
      setLoading(true);
      if (mode === "signIn") {
        await signIn(trimmed, password);
      } else {
        if (!firstName.trim() || !lastName.trim()) {
          Alert.alert("NightAdvisor", "Please provide your first and last name.");
          return;
        }
        if (!birthDate.trim()) {
          Alert.alert("NightAdvisor", "Please provide your birth date.");
          return;
        }
        const cleanUsername = normalizeUsername(username);
        if (!cleanUsername) {
          Alert.alert("NightAdvisor", "Choose a valid username (letters, numbers, underscore).");
          return;
        }
        const available = await isUsernameAvailable(cleanUsername);
        if (!available) {
          Alert.alert(
            "NightAdvisor",
            "This username is already taken. Pick one from the suggestions."
          );
          return;
        }
        skipAutoRedirectRef.current = true;
        await signUp({
          email: trimmed,
          password,
          username: cleanUsername,
          firstName,
          lastName,
          birthDate,
        });
        router.replace("/auth/preferences");
        return;
      }
    } catch (err) {
      console.log("email/password auth error", err);
      let message = "Unable to complete this action. Please try again.";
      if (err instanceof FirebaseError) {
        if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password") {
          message = "The email or password is incorrect.";
        } else if (err.code === "auth/user-not-found") {
          message = "We couldn't find an account with this email.";
        } else if (err.code === "auth/email-already-in-use") {
          message = "This email is already registered. Please sign in instead.";
        } else if (err.code === "auth/weak-password") {
          message = "Choose a stronger password (at least 6 characters).";
        }
      } else if (err instanceof Error) {
        if (err.message === "USERNAME_TAKEN") {
          message = "This username is already taken.";
        } else if (err.message === "USERNAME_INVALID") {
          message = "Username is invalid.";
        } else if (err.message === "NAME_REQUIRED") {
          message = "Please provide your name.";
        } else if (err.message === "BIRTHDATE_REQUIRED") {
          message = "Birth date is required.";
        }
      }
      Alert.alert("NightAdvisor", message);
      skipAutoRedirectRef.current = false;
    } finally {
      setLoading(false);
    }
  };

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <SafeAreaView style={styles.container}>
        <View style={styles.backdrop}>
          <View style={[styles.glow, styles.glowTop]} />
          <View style={[styles.glow, styles.glowBottom]} />
        </View>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: 40 }}
          >
            <View style={{ marginBottom: 30 }}>
              <Text style={styles.kicker}>{mode === "signIn" ? "LOG IN" : "SIGN UP"}</Text>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{helper}</Text>
            </View>

            <View style={styles.infoCard}>
            <Text style={styles.infoLabel}>Your email</Text>
            <TextInput
              placeholder="you@email.com"
              placeholderTextColor="#62626f"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              returnKeyType="done"
            />
            <Text style={[styles.infoLabel, { marginTop: 18 }]}>Password</Text>
            <TextInput
              placeholder="••••••••"
              placeholderTextColor="#62626f"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              returnKeyType="done"
            />
            {mode === "signUp" ? (
              <>
                <Text style={[styles.infoLabel, { marginTop: 18 }]}>
                  First name
                </Text>
                <TextInput
                  placeholder="Paul"
                  placeholderTextColor="#62626f"
                  value={firstName}
                  onChangeText={setFirstName}
                  style={styles.input}
                />
                <Text style={[styles.infoLabel, { marginTop: 18 }]}>
                  Last name
                </Text>
                <TextInput
                  placeholder="Henrysaget"
                  placeholderTextColor="#62626f"
                  value={lastName}
                  onChangeText={setLastName}
                  style={styles.input}
                />
                <Text style={[styles.infoLabel, { marginTop: 18 }]}>
                  Birth date
                </Text>
                <TextInput
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#62626f"
                  value={birthDate}
                  onChangeText={setBirthDate}
                  style={styles.input}
                />
                <Text style={[styles.infoLabel, { marginTop: 18 }]}>
                  Username
                </Text>
                <TextInput
                  placeholder="nightadvisor"
                  placeholderTextColor="#62626f"
                  autoCapitalize="none"
                  value={username}
                  onChangeText={setUsername}
                  style={styles.input}
                />
                <View style={{ marginTop: 8 }}>
                  {usernameStatus === "checking" ? (
                    <Text style={styles.usernameInfo}>Checking availability…</Text>
                  ) : usernameStatus === "available" ? (
                    <Text style={[styles.usernameInfo, { color: "#1DD65F" }]}>
                      Username is available
                    </Text>
                  ) : usernameStatus === "taken" ? (
                    <Text style={[styles.usernameInfo, { color: "#F87171" }]}>
                      Username already taken. Pick one below.
                    </Text>
                  ) : (
                    <Text style={styles.usernameInfo}>
                      Use letters, numbers or underscores (min 3 characters).
                    </Text>
                  )}
                  {usernameStatus === "taken" && usernameSuggestions.length > 0 ? (
                    <View style={styles.suggestionRow}>
                      {usernameSuggestions.map((option) => (
                        <Pressable
                          key={option}
                          onPress={() => setUsername(option)}
                          style={styles.suggestionPill}
                        >
                          <Text style={styles.suggestionText}>{option}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </View>
              </>
            ) : (
              <Text style={styles.infoHelper}>
                Forgotten your password? Reset it via Firebase console for now.
              </Text>
            )}
            {mode === "signUp" ? (
              <Text style={styles.infoHelper}>
                We'll use this info to complete your profile. You can always edit it later.
              </Text>
            ) : null}
            </View>

            <View style={{ marginTop: 28, gap: 14 }}>
              <Pressable
                onPress={handleSubmit}
                style={[styles.primaryButton, loading && { opacity: 0.65 }]}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryLabel}>
                    {mode === "signIn" ? "Log in" : "Create account"}
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  setMode((prev) => (prev === "signIn" ? "signUp" : "signIn"));
                  setPassword("");
                  setFirstName("");
                  setLastName("");
                  setBirthDate("");
                  setUsername("");
                  setUsernameStatus("idle");
                  setUsernameSuggestions([]);
                  skipAutoRedirectRef.current = false;
                }}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryLabel}>
                  {mode === "signIn"
                    ? "Need an account? Sign up"
                    : "Already have an account? Log in"}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => router.replace("/auth/onboarding")}
              style={{ alignItems: "center", marginTop: 24 }}
            >
              <Text style={{ color: "#777", fontSize: 13 }}>Back</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050307",
    padding: 24,
    justifyContent: "center",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  glow: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    opacity: 0.45,
  },
  glowTop: {
    top: -40,
    left: -30,
    backgroundColor: "#4B13A6",
    shadowColor: "#4B13A6",
    shadowOpacity: 0.4,
    shadowRadius: 40,
  },
  glowBottom: {
    bottom: -60,
    right: -40,
    backgroundColor: "#8A2BE2",
    shadowColor: "#8A2BE2",
    shadowOpacity: 0.4,
    shadowRadius: 40,
  },
  kicker: { color: "#9F7CFF", fontSize: 12, letterSpacing: 3 },
  title: {
    color: "#fff",
    fontSize: 36,
    fontWeight: "900",
    marginTop: 6,
  },
  subtitle: {
    color: "#8F8FA6",
    fontSize: 15,
    marginTop: 10,
    lineHeight: 22,
  },
  infoCard: {
    backgroundColor: "#0D0B13",
    padding: 20,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#1F1B2B",
  },
  infoLabel: { color: "#D1CCF5", fontSize: 13, fontWeight: "600" },
  input: {
    marginTop: 12,
    padding: 16,
    borderRadius: 14,
    backgroundColor: "#161222",
    color: "#fff",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#2C2642",
    fontSize: 16,
  },
  infoHelper: {
    color: "#6E6A86",
    fontSize: 12,
    marginTop: 10,
    lineHeight: 18,
  },
  usernameInfo: {
    color: "#8F8FA6",
    fontSize: 12,
  },
  suggestionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 8,
  },
  suggestionPill: {
    backgroundColor: "#1a1727",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#2C2642",
    marginRight: 8,
    marginBottom: 8,
  },
  suggestionText: { color: "#E2E0F5", fontSize: 12, fontWeight: "600" },
  primaryButton: {
    backgroundColor: "#8A2BE2",
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
  },
  primaryLabel: { color: "#fff", fontSize: 16, fontWeight: "700" },
  secondaryButton: {
    backgroundColor: "transparent",
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#2C2642",
    alignItems: "center",
  },
  secondaryLabel: { color: "#C8C6E4", fontSize: 14, fontWeight: "600" },
});
