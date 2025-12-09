// app/(tabs)/profile.tsx
import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { FirebaseError } from "firebase/app";
import * as Haptics from "expo-haptics";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Appearance,
  DeviceEventEmitter,
  Dimensions,
  Easing,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import ReAnimated, { FadeIn, FadeOut } from "react-native-reanimated";

/* =============================================================================
   FIREBASE
============================================================================= */
import {
  onAuthStateChanged,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "../../firebase/firebaseConfig";
import {
  logout,
  requestEmailChange,
  resendVerificationEmail,
  sendPasswordResetLink,
} from "../../firebase/auth";
import { useLanguage } from "../context/LanguageProvider";
import type { SupportedLanguage } from "../../constants/translations";
import type {
  ClubPayload as ClubEntry,
  ListPayload as ClubList,
} from "../../firebase/lists";
import { createList } from "../../firebase/lists";
import { updateUserProfile } from "../../firebase/profile";
import { uploadUserAvatar } from "../../firebase/storage";
import { LOCAL_CLUB_MAP } from "../data/localClubResolver";
import { LOCAL_IMAGES } from "../localImages";

/* =============================================================================
   THEME
============================================================================= */
type ThemeMode = "light" | "dark" | "system";
type Colors = {
  bg: string;
  surface: string;
  surfaceElev: string;
  line: string;
  text: string;
  textDim: string;
  textMute: string;
  accent: string;
  red: string;
  green: string;
};

const ACCENT = "#8A2BE2";

const LIGHT: Colors = {
  bg: "#FFFFFF",
  surface: "#F7F8FA",
  surfaceElev: "#FFFFFF",
  line: "#E6E8EC",
  text: "#0B0F14",
  textDim: "#425466",
  textMute: "#6B7A90",
  accent: ACCENT,
  red: "#EF4444",
  green: "#16A34A",
} as const;

const DARK: Colors = {
  bg: "#0B0B0B",
  surface: "#111111",
  surfaceElev: "#161616",
  line: "#1F1F1F",
  text: "#E9EEF6",
  textDim: "#B2BECA",
  textMute: "#7A8796",
  accent: ACCENT,
  red: "#EF4444",
  green: "#22C55E",
} as const;

let AsyncStorageAny: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  AsyncStorageAny =
    require("@react-native-async-storage/async-storage").default;
} catch {}

const THEME_KEY = "nightadvisor.theme";

function useTheme() {
  const [mode, setMode] = useState<ThemeMode>("system");
  const [system, setSystem] = useState(
    Appearance.getColorScheme() ?? "light"
  );

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) =>
      setSystem(colorScheme ?? "light")
    );
    return () => sub.remove();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (AsyncStorageAny) {
          const saved = await AsyncStorageAny.getItem(THEME_KEY);
          if (saved === "light" || saved === "dark" || saved === "system")
            setMode(saved);
        }
      } catch {}
    })();
  }, []);

  const scheme = mode === "system" ? system : mode;
  const colors: Colors = scheme === "dark" ? DARK : LIGHT;

  const setModePersist = async (m: ThemeMode) => {
    setMode(m);
    try {
      if (AsyncStorageAny) await AsyncStorageAny.setItem(THEME_KEY, m);
    } catch {}
  };

  return { mode, setMode: setModePersist, colors, scheme };
}

const fillTemplate = (
  template: string,
  replacements: Record<string, string | number>
) =>
  Object.entries(replacements).reduce(
    (acc, [key, value]) => acc.split(`{{${key}}}`).join(String(value)),
    template
  );

/* =============================================================================
   GOOGLE PLACES CONFIG (favorites)
============================================================================= */
const GOOGLE_PLACES_API_KEY: string | undefined =
  (Constants.expoConfig?.extra?.GOOGLE_PLACES_KEY as string | undefined) ||
  ((Constants as any).manifest?.extra?.GOOGLE_PLACES_KEY as string | undefined);

const buildPhotoUrl = (ref?: string) => {
  if (!ref || !GOOGLE_PLACES_API_KEY)
    return "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop";
  return `https://maps.googleapis.com/maps/api/place/photo?maxwidth=800&photo_reference=${encodeURIComponent(
    ref
  )}&key=${GOOGLE_PLACES_API_KEY}`;
};

const FAVORITE_PLACEHOLDER_IMG = buildPhotoUrl();

const getFavoriteImageSource = (item: FavoriteClubPreview) => {
  if (item.source === "local") {
    const localImg = LOCAL_IMAGES[item.id];
    if (localImg) return localImg;
  }
  if (item.image) return { uri: item.image };
  return { uri: FAVORITE_PLACEHOLDER_IMG };
};

/* =============================================================================
   USER & DATA TYPES
============================================================================= */
type ProfileLink = {
  id: string;
  label: string;
  url: string;
};

type AccountSettingsState = {
  pushNotifications: boolean;
  emailNotifications: boolean;
  privateProfile: boolean;
};

type UserProfileState = {
  username: string;
  display: string;
  avatar: string;
  location: string;
  pronouns: string;
  bio: string;
  stats: {
    followers: number;
    following: number;
  };
  links: ProfileLink[];
};

const EMPTY_USER: UserProfileState = {
  username: "",
  display: "",
  avatar: "",
  location: "",
  pronouns: "",
  bio: "",
  stats: {
    followers: 0,
    following: 0,
  },
  links: [],
};

const DEFAULT_ACCOUNT_SETTINGS: AccountSettingsState = {
  pushNotifications: true,
  emailNotifications: false,
  privateProfile: false,
};

type FavoriteClubPreview = {
  id: string;
  name?: string;
  city?: string;
  address?: string;
  source?: "local" | "google" | string;
  image?: string | null;
};

const sanitizeFavoriteClubs = (value: any): FavoriteClubPreview[] => {
  if (!Array.isArray(value)) return [];
  const cleaned: FavoriteClubPreview[] = [];
  value.forEach((entry) => {
    if (!entry || typeof entry !== "object") return;
    const id = typeof entry.id === "string" ? entry.id : "";
    if (!id) return;
    cleaned.push({
      id,
      name:
        typeof entry.name === "string" && entry.name.trim()
          ? entry.name
          : "Favorite club",
      city:
        typeof entry.city === "string" && entry.city.trim()
          ? entry.city
          : typeof entry.address === "string"
          ? entry.address
          : undefined,
      address: typeof entry.address === "string" ? entry.address : undefined,
      source: entry.source === "local" ? "local" : "google",
      image:
        typeof entry.image === "string" && entry.image.trim()
          ? entry.image
          : undefined,
    });
  });
  return cleaned;
};

const orderFavoriteEntries = (
  entries: FavoriteClubPreview[],
  ids: string[]
) => {
  const map = new Map(entries.map((entry) => [entry.id, entry] as const));
  return ids
    .map((id) => map.get(id))
    .filter((entry): entry is FavoriteClubPreview => Boolean(entry));
};

/* ---- Activity & Reviews ---- */
type ActivityItem = {
  id: string;
  text: string;
  ago: string;
  icon: keyof typeof Ionicons.glyphMap;
};

type UserReview = {
  id: string;
  club: string;
  city: string;
  stars: number;
  text: string;
  createdAt: number;
};

/* ---- Posts ---- */
type ProfilePost = {
  id: string;
  imageUrl: string;
  caption?: string;
  createdAt: number;
};

/* =============================================================================
   UI HELPERS
============================================================================= */
const Divider = ({
  colors,
  inset = 16,
}: {
  colors: Colors;
  inset?: number;
}) => (
  <View
    style={{
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.line,
      marginLeft: inset,
    }}
  />
);

const SectionTitle = ({
  colors,
  children,
}: {
  colors: Colors;
  children: React.ReactNode;
}) => (
  <Text style={{ color: colors.text, fontWeight: "800", fontSize: 16 }}>
    {children}
  </Text>
);

/** ⭐ Rating avec demi-étoiles */
const StarRating = ({
  rating,
  size = 14,
}: {
  rating: number;
  size?: number;
}) => {
  const stars: React.ReactNode[] = [];
  for (let i = 1; i <= 5; i++) {
    let name: keyof typeof Ionicons.glyphMap = "star-outline";
    if (rating >= i) name = "star";
    else if (rating >= i - 0.5) name = "star-half";
    stars.push(
      <Ionicons
        key={i}
        name={name}
        size={size}
        color="#FBBF24"
        style={{ marginLeft: i === 1 ? 0 : 2 }}
      />
    );
  }
  return <View style={{ flexDirection: "row" }}>{stars}</View>;
};

/* =============================================================================
   TOP BAR
============================================================================= */
const TopBar = ({
  colors,
  username,
  onOpenSettings,
  onNotif,
  localize,
}: {
  colors: Colors;
  username: string;
  onOpenSettings(): void;
  onNotif(): void;
  localize(value: string): string;
}) => (
  <View style={[styles.topBar, { backgroundColor: colors.bg }]}>
    <Pressable style={styles.topIcon} onPress={onOpenSettings} hitSlop={10}>
      <Ionicons name="settings-outline" size={20} color={colors.text} />
    </Pressable>
    <Text numberOfLines={1} style={[styles.topTitle, { color: colors.text }]}>
      {username || localize("Profile")}
    </Text>
    <Pressable style={styles.topIcon} onPress={onNotif} hitSlop={10}>
      <Ionicons name="notifications-outline" size={20} color={colors.text} />
    </Pressable>
  </View>
);

/* =============================================================================
   SETTINGS MODAL
============================================================================= */
const SectionHeader = ({
  colors,
  label,
}: {
  colors: Colors;
  label: string;
}) => (
  <Text
    style={{
      color: colors.textMute,
      fontSize: 11,
      letterSpacing: 1,
      marginTop: 18,
      marginBottom: 8,
      paddingHorizontal: 16,
    }}
  >
    {label}
  </Text>
);

const SettingsModal = ({
  open,
  onClose,
  colors,
  mode,
  setMode,
  onOpenEdit,
  savedPublications,
  onDeleteSaved,
  username,
  displayName,
  email,
  onShareProfile,
  settings,
  onChangeSettings,
  isAuthenticated,
  language,
  onSelectLanguage,
  localize,
  t,
}: {
  open: boolean;
  onClose(): void;
  colors: Colors;
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  onOpenEdit(): void;
  savedPublications: ProfilePost[];
  onDeleteSaved: (id: string) => void;
  username: string;
  displayName: string;
  email: string | null | undefined;
  onShareProfile(): void;
  settings: AccountSettingsState;
  onChangeSettings: (partial: Partial<AccountSettingsState>) => void;
  isAuthenticated: boolean;
  language: SupportedLanguage;
  onSelectLanguage(next: SupportedLanguage): void;
  localize(value: string): string;
  t(key: string, fallback?: string): string;
}) => {
  const [signingOut, setSigningOut] = useState(false);
  const [busyAction, setBusyAction] = useState<null | "reset" | "verify">(
    null
  );
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailDraft, setEmailDraft] = useState(email || "");
  const [emailError, setEmailError] = useState("");
  const [changingEmail, setChangingEmail] = useState(false);

  useEffect(() => {
    setEmailDraft(email || "");
  }, [email]);

  useEffect(() => {
    if (!open) {
      setEmailDialogOpen(false);
      setBusyAction(null);
    }
  }, [open]);

  const Row = ({
    label,
    value,
    onPress,
    danger,
  }: {
    label: string;
    value?: string;
    onPress?: () => void;
    danger?: boolean;
  }) => (
    <Pressable
      android_ripple={
        onPress ? { color: colors.line, foreground: false } : undefined
      }
      onPress={
        onPress
          ? () => {
              Haptics.selectionAsync().catch(() => {});
              onPress();
            }
          : undefined
      }
      style={({ pressed }) => [
        styles.settingRow,
        {
          borderColor: colors.line,
          opacity: onPress && pressed ? 0.6 : 1,
        },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text
          style={[
            styles.settingLabel,
            { color: danger ? colors.red : colors.text },
          ]}
        >
          {label}
        </Text>
        {value ? (
          <Text
            numberOfLines={2}
            style={{ color: colors.textDim, marginTop: 4, fontSize: 13 }}
          >
            {value}
          </Text>
        ) : null}
      </View>
      {onPress ? (
        <Ionicons
          name="chevron-forward"
          size={16}
          color={danger ? colors.red : colors.textMute}
        />
      ) : null}
    </Pressable>
  );

  const ToggleRow = ({
    label,
    helper,
    value,
    onToggle,
    disabled,
  }: {
    label: string;
    helper?: string;
    value: boolean;
    onToggle: (v: boolean) => void;
    disabled?: boolean;
  }) => (
    <View style={[styles.settingRow, { borderColor: colors.line }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.settingLabel, { color: colors.text }]}>
          {label}
        </Text>
        {helper ? (
          <Text style={{ color: colors.textMute, marginTop: 4, fontSize: 11 }}>
            {helper}
          </Text>
        ) : null}
        {disabled ? (
          <Text
            style={{
              color: colors.textDim,
              marginTop: 4,
              fontSize: 11,
            }}
          >
            {localize("Sign in to manage this")}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={(val) => {
          if (disabled) {
            Alert.alert(
              "NightAdvisor",
              localize("You need to be logged in to update this setting.")
            );
            return;
          }
          Haptics.selectionAsync().catch(() => {});
          onToggle(val);
        }}
        trackColor={{ false: colors.line, true: colors.accent }}
        thumbColor="#fff"
      />
    </View>
  );

  const ensureAuthenticated = (action: string) => {
    if (!isAuthenticated) {
      Alert.alert(
        "NightAdvisor",
        fillTemplate(
          t("profile.alert.loginAction", "Log in to {{action}}."),
          { action: localize(action) }
        )
      );
      return false;
    }
    return true;
  };

  const ensureEmailOnFile = () => {
    if (!email) {
      Alert.alert(
        "NightAdvisor",
        localize("Add an e-mail address to your account first.")
      );
      return false;
    }
    return true;
  };

  const parseError = (error: unknown, fallback: string) => {
    if (error instanceof FirebaseError) {
      if (error.code === "auth/requires-recent-login") {
        return localize(
          "For security reasons, sign in again before performing this action."
        );
      }
      if (error.code === "auth/invalid-email") {
        return localize("Enter a valid e-mail address.");
      }
      if (error.code === "auth/missing-email") {
        return localize("Add an e-mail address to your account first.");
      }
      return error.message;
    }
    if (error instanceof Error) return error.message;
    return localize(fallback);
  };

  const handlePasswordReset = async () => {
    if (!ensureAuthenticated("reset your password") || !ensureEmailOnFile()) {
      return;
    }
    try {
      setBusyAction("reset");
      await sendPasswordResetLink(email || undefined);
      Alert.alert(
        "NightAdvisor",
        fillTemplate(
          t(
            "profile.alert.resetEmailSent",
            "We sent a reset e-mail to {{email}}. Follow the link in that message to choose a new password."
          ),
          { email: email || "" }
        )
      );
    } catch (err) {
      console.log("password reset email error", err);
      Alert.alert(
        "NightAdvisor",
        parseError(
          err,
          "Unable to send the reset e-mail. Please try again in a moment."
        )
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerificationEmail = async () => {
    if (!ensureAuthenticated("resend the verification e-mail")) {
      return;
    }
    try {
      setBusyAction("verify");
      await resendVerificationEmail();
      Alert.alert(
        "NightAdvisor",
        localize(
          "Verification e-mail sent. Open the link on the same device to confirm."
        )
      );
    } catch (err) {
      console.log("verification email error", err);
      Alert.alert(
        "NightAdvisor",
        parseError(
          err,
          "Unable to send the verification e-mail. Please try again."
        )
      );
    } finally {
      setBusyAction(null);
    }
  };

  const openEmailChangeDialog = () => {
    if (!ensureAuthenticated("update your e-mail")) return;
    setEmailError("");
    setEmailDraft(email || "");
    setEmailDialogOpen(true);
  };

  const handleEmailChange = async () => {
    if (!ensureAuthenticated("update your e-mail")) return;
    const nextEmail = emailDraft.trim().toLowerCase();
    if (!nextEmail || !nextEmail.includes("@")) {
      setEmailError(
        t("profile.email.invalid", "Please enter a valid e-mail address.")
      );
      return;
    }
    try {
      setChangingEmail(true);
      await requestEmailChange(nextEmail);
      Alert.alert(
        "NightAdvisor",
        fillTemplate(
          t(
            "profile.alert.emailChangeSent",
            "We sent a confirmation to {{email}}. Open the link to finish updating your e-mail address."
          ),
          { email: nextEmail }
        )
      );
      setEmailDialogOpen(false);
    } catch (err) {
      console.log("change email error", err);
      setEmailError(
        parseError(
          err,
          "Unable to send the confirmation e-mail. Please try again."
        )
      );
    } finally {
      setChangingEmail(false);
    }
  };

  const infoName =
    displayName?.trim().length > 0
      ? displayName
      : username
      ? `@${username}`
      : localize("Guest mode");
  const profileUrl = username
    ? `https://nightadvisor.app/u/${username}`
    : "https://nightadvisor.app/profile";

  const languageChoices = useMemo(
    () => [
      {
        value: "en" as SupportedLanguage,
        label: t("profile.settings.language.option.en", "English"),
      },
      {
        value: "fr" as SupportedLanguage,
        label: t("profile.settings.language.option.fr", "Français"),
      },
    ],
    [t]
  );

  const openSupportEmail = () =>
    Linking.openURL(
      "mailto:hello@nightadvisor.app?subject=Support"
    ).catch(() =>
      Alert.alert(
        "NightAdvisor",
        localize("Cannot open the email app right now.")
      )
    );

  const handleThemeChange = (next: ThemeMode) => {
    if (next === mode) return;
    Haptics.selectionAsync().catch(() => {});
    setMode(next);
  };

  const handleToggleSetting =
    (key: keyof AccountSettingsState) =>
    (v: boolean) => {
      if (!isAuthenticated) {
        Alert.alert(
          "NightAdvisor",
          localize("Log in to update this preference.")
        );
        return;
      }
      onChangeSettings({ [key]: v });
    };

  const inviteFriends = async () => {
    try {
      await Share.share({
        message: localize(
          "NightAdvisor • Discover the best clubs worldwide.\nDownload: https://nightadvisor.app/download"
        ),
      });
    } catch {}
  };

  const rateNightAdvisor = () => {
    Linking.openURL("https://nightadvisor.app/rate").catch(() =>
      Alert.alert(
        "NightAdvisor",
        localize("Unable to open the store right now.")
      )
    );
  };

  const executeSignOut = async () => {
    try {
      setSigningOut(true);
      await logout();
      onClose();
    } catch (e) {
      console.log("logout error", e);
      Alert.alert(
        "NightAdvisor",
        localize("Unable to sign out right now. Please try again.")
      );
    } finally {
      setSigningOut(false);
    }
  };

  const confirmSignOut = () => {
    Haptics.selectionAsync().catch(() => {});
    Alert.alert(
      localize("Sign out"),
      localize("Do you really want to sign out?"),
      [
        { text: localize("Cancel"), style: "cancel" },
        {
          text: localize("Sign out"),
          style: "destructive",
          onPress: executeSignOut,
        },
      ]
    );
  };

  return (
    <>
      <Modal
      transparent
      visible={open}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.sheetWrap}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, borderColor: colors.line },
          ]}
        >
          <View
            style={[
              styles.sheetHeader,
              {
                borderColor: colors.line,
                backgroundColor: colors.surfaceElev,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onClose();
              }}
            >
              <Text
                style={{
                  color: colors.textDim,
                  fontWeight: "700",
                  fontSize: 13,
                }}
              >
                Cancel
              </Text>
            </Pressable>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              Settings
            </Text>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                onClose();
              }}
            >
              <Text
                style={{
                  color: colors.accent,
                  fontWeight: "700",
                  fontSize: 13,
                }}
              >
                Done
              </Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
            <View
              style={[
                styles.infoCard,
                {
                  borderColor: colors.line,
                  backgroundColor: colors.surfaceElev,
                },
              ]}
            >
              <Text
                style={{
                  color: colors.textMute,
                  fontSize: 11,
                  letterSpacing: 0.4,
                  fontWeight: "700",
                }}
              >
                SIGNED IN AS
              </Text>
              <Text
                style={{
                  color: colors.text,
                  fontWeight: "800",
                  fontSize: 16,
                  marginTop: 6,
                }}
              >
                {infoName}
              </Text>
              {username ? (
                <Text
                  style={{
                    color: colors.textDim,
                    marginTop: 4,
                    fontSize: 13,
                  }}
                >
                  @{username}
                </Text>
              ) : null}
              {email ? (
                <Text
                  style={{
                    color: colors.textMute,
                    marginTop: 2,
                    fontSize: 12,
                  }}
                >
                  {email}
                </Text>
              ) : null}
            </View>

            <SectionHeader colors={colors} label={localize("PROFILE")} />
            <Row label={localize("Edit profile")} onPress={onOpenEdit} />
            <Row
              label={localize("Share my profile")}
              value={profileUrl.replace("https://", "")}
              onPress={onShareProfile}
            />
            <Row
              label={localize("Invite friends")}
              value={localize("Share NightAdvisor")}
              onPress={inviteFriends}
            />

            <SectionHeader colors={colors} label={localize("SAVED POSTS")} />
            {savedPublications.length === 0 ? (
              <Text
                style={{
                  color: colors.textMute,
                  fontSize: 12,
                  paddingHorizontal: 16,
                  marginBottom: 8,
                }}
              >
                {localize(
                  "No saved posts yet. Save them from Home or Friends."
                )}
              </Text>
            ) : (
              <>
                <Text
                  style={{
                    color: colors.textDim,
                    fontSize: 12,
                    paddingHorizontal: 16,
                    marginBottom: 6,
                  }}
                >
                  Deleting a post here removes it for everyone.
                </Text>
                {savedPublications.map((p) => (
                  <View
                    key={p.id}
                    style={{
                      marginHorizontal: 16,
                      marginBottom: 10,
                      borderRadius: 12,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: colors.line,
                      backgroundColor: colors.surfaceElev,
                      flexDirection: "row",
                      padding: 10,
                      alignItems: "center",
                    }}
                  >
                    <Image
                      source={{ uri: p.imageUrl }}
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: 12,
                        backgroundColor: colors.surfaceElev,
                        marginRight: 12,
                      }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={2}
                        style={{
                          color: colors.text,
                          fontSize: 13,
                          fontWeight: "600",
                        }}
                      >
                        {p.caption || localize("No caption")}
                      </Text>
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 11,
                          marginTop: 3,
                        }}
                      >
                        {localize("Saved post")}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        Alert.alert(
                          localize("Delete post"),
                          localize(
                            "This will permanently delete the post for everyone."
                          ),
                          [
                            { text: localize("Cancel"), style: "cancel" },
                            {
                              text: localize("Delete"),
                              style: "destructive",
                              onPress: () => onDeleteSaved(p.id),
                            },
                          ]
                        );
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: colors.surface,
                      }}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={18}
                        color={colors.red}
                      />
                    </Pressable>
                  </View>
                ))}
              </>
            )}

            <SectionHeader
              colors={colors}
              label={localize("PRIVACY & ALERTS")}
            />
            <ToggleRow
              label={localize("Private profile")}
              helper={localize(
                "Only approved followers can view your lists and activity."
              )}
              value={settings.privateProfile}
              onToggle={handleToggleSetting("privateProfile")}
              disabled={!isAuthenticated}
            />
            <ToggleRow
              label={localize("Push notifications")}
              helper={localize(
                "Get alerts for new messages, friend requests and list activity."
              )}
              value={settings.pushNotifications}
              onToggle={handleToggleSetting("pushNotifications")}
              disabled={!isAuthenticated}
            />
            <ToggleRow
              label={localize("Email updates")}
              helper={localize("Occasional tips and important account changes.")}
              value={settings.emailNotifications}
              onToggle={handleToggleSetting("emailNotifications")}
              disabled={!isAuthenticated}
            />

            <SectionHeader
              colors={colors}
              label={t("profile.settings.language.heading", "LANGUAGE")}
            />
            <View
              style={[
                styles.themeRow,
                {
                  borderColor: colors.line,
                  backgroundColor: colors.surfaceElev,
                },
              ]}
            >
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                {t("profile.settings.language.heading", "Language")}
              </Text>
              <View style={styles.themeOptions}>
                {languageChoices.map((opt, index, arr) => {
                  const active = language === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => onSelectLanguage(opt.value)}
                      style={({ pressed }) => [
                        styles.themePill,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.bg,
                          borderColor: active ? colors.accent : colors.line,
                          marginRight: index === arr.length - 1 ? 0 : 8,
                          opacity: pressed ? 0.85 : 1,
                          transform: [{ scale: pressed ? 0.97 : 1 }],
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? "#fff" : colors.text,
                          fontWeight: active ? "700" : "600",
                          fontSize: 13,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text
                style={{
                  marginTop: 8,
                  color: colors.textMute,
                  fontSize: 11,
                }}
              >
                {t(
                  "profile.settings.language.helper",
                  "Content updates instantly."
                )}
              </Text>
            </View>

            <SectionHeader colors={colors} label={localize("APPEARANCE")} />
            <View
              style={[
                styles.themeRow,
                {
                  borderColor: colors.line,
                  backgroundColor: colors.surfaceElev,
                },
              ]}
            >
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                Theme
              </Text>
              <View style={styles.themeOptions}>
                {[
                  { label: "System", value: "system" },
                  { label: "Light", value: "light" },
                  { label: "Dark", value: "dark" },
                ].map((opt, index, arr) => {
                  const active = opt.value === mode;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => handleThemeChange(opt.value as ThemeMode)}
                      style={({ pressed }) => [
                        styles.themePill,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.bg,
                          borderColor: active ? colors.accent : colors.line,
                          marginRight: index === arr.length - 1 ? 0 : 8,
                          opacity: pressed ? 0.85 : 1,
                          transform: [{ scale: pressed ? 0.97 : 1 }],
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? "#fff" : colors.text,
                          fontWeight: active ? "700" : "600",
                          fontSize: 13,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <SectionHeader colors={colors} label={localize("SUPPORT")} />
            <Row
              label={localize("Contact support")}
              value="hello@nightadvisor.app"
              onPress={openSupportEmail}
            />
            <Row
              label={localize("Rate NightAdvisor")}
              value={localize("App Store & Play Store")}
              onPress={rateNightAdvisor}
            />

            <SectionHeader colors={colors} label={localize("ACCOUNT")} />
            <Row
              label={localize("Reset password")}
              value={
                busyAction === "reset"
                  ? localize("Sending reset e-mail…")
                  : email
                  ? fillTemplate(
                      t(
                        "profile.account.resetLinkValue",
                        "Send a reset link to {{email}}"
                      ),
                      { email }
                    )
                  : localize("Add an e-mail address first.")
              }
              onPress={handlePasswordReset}
            />
            <Row
              label={localize("Change e-mail address")}
              value={email || localize("Add an e-mail address")}
              onPress={openEmailChangeDialog}
            />
            <Row
              label={localize("Resend verification e-mail")}
              value={
                busyAction === "verify"
                  ? localize("Sending verification…")
                  : localize("Need to test the verification link? Tap here.")
              }
              onPress={handleVerificationEmail}
            />
            <Row
              label={localize("Sign out")}
              onPress={confirmSignOut}
              danger
              value={signingOut ? localize("Signing out…") : undefined}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>

      <Modal
        transparent
        visible={emailDialogOpen}
        animationType="fade"
        onRequestClose={() => setEmailDialogOpen(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              padding: 24,
            }}
          >
            <Pressable
              style={[
                StyleSheet.absoluteFillObject,
                { backgroundColor: "#0009" },
              ]}
              onPress={() => setEmailDialogOpen(false)}
            />
            <View
              style={{
                borderRadius: 18,
                padding: 20,
                backgroundColor: colors.surface,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: colors.line,
              }}
            >
              <Text
                style={{
                  color: colors.text,
                  fontWeight: "800",
                  fontSize: 16,
                }}
              >
                Update your e-mail
              </Text>
              <Text
                style={{
                  color: colors.textMute,
                  fontSize: 13,
                  marginTop: 6,
                  lineHeight: 20,
                }}
              >
                {t(
                  "profile.email.dialogHelper",
                  "We'll e-mail a security link to the new address. Open it to confirm the change."
                )}
              </Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={emailDraft}
                onChangeText={(text) => {
                  setEmailError("");
                  setEmailDraft(text);
                }}
                placeholder={localize("you@email.com")}
                placeholderTextColor={colors.textMute}
                style={{
                  marginTop: 18,
                  borderRadius: 14,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.line,
                  padding: 14,
                  backgroundColor: colors.surfaceElev,
                  color: colors.text,
                }}
              />
              {emailError ? (
                <Text
                  style={{
                    color: colors.red,
                    fontSize: 12,
                    marginTop: 6,
                  }}
                >
                  {emailError}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  marginTop: 20,
                  gap: 12,
                }}
              >
                <Pressable
                  onPress={() => setEmailDialogOpen(false)}
                  style={({ pressed }) => ({
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: 12,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.line,
                    opacity: pressed ? 0.8 : 1,
                  })}
                >
                  <Text style={{ color: colors.text, fontWeight: "600" }}>
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handleEmailChange}
                  disabled={changingEmail}
                  style={({ pressed }) => ({
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: 12,
                    backgroundColor: colors.accent,
                    opacity: pressed || changingEmail ? 0.8 : 1,
                    minWidth: 120,
                    alignItems: "center",
                  })}
                >
                  {changingEmail ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontWeight: "700" }}>
                      Send link
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
};

/* =============================================================================
   EDIT PROFILE (FULL SCREEN + LINKS)
============================================================================= */
type EditProfileValue = {
  display: string;
  location: string;
  pronouns: string;
  bio: string;
  avatar: string;
  links: ProfileLink[];
};

const EditProfileModal = ({
  open,
  onClose,
  colors,
  initialValue,
  onSave,
  localize,
}: {
  open: boolean;
  onClose(): void;
  colors: Colors;
  initialValue: EditProfileValue;
  onSave: (v: EditProfileValue) => Promise<void> | void;
  localize(value: string): string;
}) => {
  const [value, setValue] = useState<EditProfileValue>(initialValue);
  const [kbHeight, setKbHeight] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (e) => setKbHeight(e.endCoordinates.height)
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKbHeight(0)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const setField =
    (k: keyof EditProfileValue) =>
    (t: any) =>
      setValue((prev) => ({ ...prev, [k]: t }));

  const updateLink = (id: string, partial: Partial<ProfileLink>) => {
    setValue((prev) => ({
      ...prev,
      links: prev.links.map((l) =>
        l.id === id ? { ...l, ...partial } : l
      ),
    }));
  };

  const addLink = () => {
    const id = `link_${Date.now()}`;
    setValue((prev) => ({
      ...prev,
      links: [...prev.links, { id, label: "", url: "" }],
    }));
  };

  const removeLink = (id: string) => {
    setValue((prev) => ({
      ...prev,
      links: prev.links.filter((l) => l.id !== id),
    }));
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      await onSave(value);
    } catch (e) {
      console.log("EditProfile save error", e);
      Alert.alert("NightAdvisor", localize("Could not save your profile."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: DARK.surface }}>
        <View
          style={[
            styles.sheetHeader,
            {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderColor: DARK.line,
              backgroundColor: DARK.surfaceElev,
            },
          ]}
        >
          <Pressable onPress={onClose}>
            <Text style={{ color: DARK.textDim, fontSize: 13 }}>
              {localize("Cancel")}
            </Text>
          </Pressable>
          <Text style={[styles.sheetTitle, { color: DARK.text }]}>
            {localize("Edit profile")}
          </Text>
          <Pressable onPress={handleSave} disabled={saving}>
            <Text
              style={{
                color: DARK.green,
                fontSize: 13,
                opacity: saving ? 0.5 : 1,
              }}
            >
              {saving ? localize("Saving…") : localize("Done")}
            </Text>
          </Pressable>
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: 16,
              paddingBottom: kbHeight + 24,
            }}
            showsVerticalScrollIndicator={false}
          >
            {/* Avatar URL */}
            <Text style={[styles.settingLabel, { color: DARK.text }]}>
              {localize("Avatar URL (optional)")}
            </Text>
            <TextInput
              value={value.avatar}
              onChangeText={setField("avatar")}
              placeholder={localize("https://…")}
              placeholderTextColor={DARK.textMute}
              style={[
                styles.input,
                {
                  borderColor: DARK.line,
                  color: DARK.text,
                  backgroundColor: DARK.surfaceElev,
                },
              ]}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text
              style={[
                styles.settingLabel,
                { color: DARK.text, marginTop: 14 },
              ]}
            >
              {localize("Display name")}
            </Text>
            <TextInput
              value={value.display}
              onChangeText={setField("display")}
              placeholder={localize("Your name")}
              placeholderTextColor={DARK.textMute}
              style={[
                styles.input,
                {
                  borderColor: DARK.line,
                  color: DARK.text,
                  backgroundColor: DARK.surfaceElev,
                },
              ]}
            />

            <Text
              style={[
                styles.settingLabel,
                { color: DARK.text, marginTop: 14 },
              ]}
            >
              {localize("City")}
            </Text>
            <TextInput
              value={value.location}
              onChangeText={setField("location")}
              placeholder={localize("City, country")}
              placeholderTextColor={DARK.textMute}
              style={[
                styles.input,
                {
                  borderColor: DARK.line,
                  color: DARK.text,
                  backgroundColor: DARK.surfaceElev,
                },
              ]}
            />

            <Text
              style={[
                styles.settingLabel,
                { color: DARK.text, marginTop: 14 },
              ]}
            >
              {localize("Pronouns")}
            </Text>
            <TextInput
              value={value.pronouns}
              onChangeText={setField("pronouns")}
              placeholder={localize("He/Him, She/Her…")}
              placeholderTextColor={DARK.textMute}
              style={[
                styles.input,
                {
                  borderColor: DARK.line,
                  color: DARK.text,
                  backgroundColor: DARK.surfaceElev,
                },
              ]}
            />

            <Text
              style={[
                styles.settingLabel,
                { color: DARK.text, marginTop: 14 },
              ]}
            >
              {localize("Bio")}
            </Text>
            <TextInput
              value={value.bio}
              onChangeText={setField("bio")}
              placeholder={localize("Tell people who you are…")}
              placeholderTextColor={DARK.textMute}
              style={[
                styles.input,
                {
                  borderColor: DARK.line,
                  color: DARK.text,
                  backgroundColor: DARK.surfaceElev,
                  height: 110,
                  textAlignVertical: "top",
                },
              ]}
              multiline
            />

            {/* LINKS */}
            <Text
              style={[
                styles.settingLabel,
                { color: DARK.text, marginTop: 18 },
              ]}
            >
              {localize("Links")}
            </Text>
            <Text
              style={{
                color: DARK.textMute,
                fontSize: 12,
                marginTop: 4,
              }}
            >
              {localize("Add links to Instagram, website, ticketing, etc.")}
            </Text>

            {value.links.map((link) => (
              <View
                key={link.id}
                style={{
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: DARK.line,
                  borderRadius: 10,
                  padding: 10,
                  marginTop: 10,
                  backgroundColor: DARK.surfaceElev,
                }}
              >
                <Text
                  style={{
                    color: DARK.textDim,
                    fontSize: 12,
                    marginBottom: 4,
                  }}
                >
                  {localize("Label")}
                </Text>
                <TextInput
                  value={link.label}
                  onChangeText={(t) => updateLink(link.id, { label: t })}
                  placeholder={localize("Instagram, Website, Tickets…")}
                  placeholderTextColor={DARK.textMute}
                  style={{
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: DARK.line,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    color: DARK.text,
                    fontSize: 14,
                  }}
                />

                <Text
                  style={{
                    color: DARK.textDim,
                    fontSize: 12,
                    marginTop: 8,
                    marginBottom: 4,
                  }}
                >
                  {localize("URL")}
                </Text>
                <TextInput
                  value={link.url}
                  onChangeText={(t) => updateLink(link.id, { url: t })}
                  placeholder={localize("https://…")}
                  placeholderTextColor={DARK.textMute}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: DARK.line,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    color: DARK.text,
                    fontSize: 14,
                  }}
                />

                <Pressable
                  onPress={() => removeLink(link.id)}
                  style={{
                    marginTop: 8,
                    alignSelf: "flex-start",
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 999,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: DARK.red,
                  }}
                >
                  <Text
                    style={{
                      color: DARK.red,
                      fontSize: 11,
                      fontWeight: "600",
                    }}
                  >
                    {localize("Remove")}
                  </Text>
                </Pressable>
              </View>
            ))}

            <Pressable
              onPress={addLink}
              style={{
                marginTop: 10,
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 999,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: DARK.line,
                alignSelf: "flex-start",
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons name="add-outline" size={16} color={DARK.text} />
              <Text
                style={{
                  color: DARK.text,
                  fontSize: 13,
                  fontWeight: "600",
                  marginLeft: 6,
                }}
              >
                {localize("Add link")}
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

/* =============================================================================
   REVIEW SORT MODAL
============================================================================= */
type ReviewSort = "Recent" | "Oldest" | "Highest" | "Lowest";

const ReviewSortModal = ({
  open,
  onClose,
  colors,
  current,
  onPick,
  localize,
}: {
  open: boolean;
  onClose(): void;
  colors: Colors;
  current: ReviewSort;
  onPick: (v: ReviewSort) => void;
  localize(value: string): string;
}) => {
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) {
      Animated.timing(slide, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    } else {
      slide.setValue(0);
    }
  }, [open, slide]);

  const translateY = slide.interpolate({
    inputRange: [0, 1],
    outputRange: [30, 0],
  });
  const opacity = slide;

  const Opt = ({
    value,
    label,
    icon,
  }: {
    value: ReviewSort;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }) => {
    const active = current === value;
    return (
      <Pressable
        onPress={() => {
          onPick(value);
          onClose();
        }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingVertical: 10,
        }}
      >
        <Ionicons
          name={icon}
          size={18}
          color={active ? colors.accent : colors.textDim}
          style={{ width: 24 }}
        />
        <Text
          style={{
            color: active ? colors.accent : colors.text,
            fontWeight: active ? ("800" as const) : ("600" as const),
            fontSize: 14,
          }}
        >
          {localize(label)}
        </Text>
        <View style={{ flex: 1 }} />
        {active ? (
          <Ionicons name="checkmark" size={18} color={colors.accent} />
        ) : null}
      </Pressable>
    );
  };

  return (
    <Modal
      transparent
      visible={open}
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.sortBackdrop} onPress={onClose}>
        <Animated.View
          style={[
            styles.sortCard,
            {
              backgroundColor: colors.surfaceElev,
              borderColor: colors.line,
              transform: [{ translateY }],
              opacity,
            },
          ]}
        >
          <Text
            style={{
              color: colors.textDim,
              fontWeight: "700",
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            {localize("Sort reviews")}
          </Text>
          <Opt value="Recent" label="Most recent" icon="time-outline" />
          <Opt
            value="Oldest"
            label="Oldest first"
            icon="play-skip-back-outline"
          />
          <Opt
            value="Highest"
            label="Highest rating"
            icon="star-outline"
          />
          <Opt
            value="Lowest"
            label="Lowest rating"
            icon="star-half-outline"
          />
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

/* =============================================================================
   CREATE LIST MODAL
============================================================================= */
type ListDraft = {
  title: string;
  description: string;
  collaborative: boolean;
  private: boolean;
};

const CreateListModal = ({
  open,
  onClose,
  colors,
  onCreate,
  localize,
}: {
  open: boolean;
  onClose(): void;
  colors: Colors;
  onCreate: (draft: ListDraft) => void;
  localize(value: string): string;
}) => {
  const [draft, setDraft] = useState<ListDraft>({
    title: "",
    description: "",
    collaborative: false,
    private: false,
  });

  useEffect(() => {
    if (open) {
      setDraft({
        title: "",
        description: "",
        collaborative: false,
        private: false,
      });
    }
  }, [open]);

  const disabled = !draft.title.trim();

  const update = (partial: Partial<ListDraft>) =>
    setDraft((d) => ({ ...d, ...partial }));

  const handleSave = () => {
    if (disabled) {
      Alert.alert(localize("Playlist name"), localize("Please enter a list name."));
      return;
    }
    onCreate(draft);
    onClose();
  };

  return (
    <Modal
      transparent
      visible={open}
      animationType="slide"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingTop: Platform.OS === "android" ? 8 : 0,
            paddingBottom: 10,
          }}
        >
          <Pressable onPress={onClose} hitSlop={10}>
            <Text
              style={{
                color: colors.accent,
                fontWeight: "700",
                fontSize: 13,
              }}
            >
              {localize("Cancel")}
            </Text>
          </Pressable>
          <Text
            style={{
              flex: 1,
              textAlign: "center",
              color: colors.text,
              fontWeight: "800",
              fontSize: 16,
            }}
          >
            {localize("Create a list")}
          </Text>
          <Pressable onPress={handleSave} disabled={disabled} hitSlop={10}>
            <Text
              style={{
                color: disabled ? colors.textMute : colors.accent,
                fontWeight: "700",
                fontSize: 13,
              }}
            >
              {localize("Save")}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{
              width: "100%",
              aspectRatio: 1.4,
              borderRadius: 16,
              backgroundColor: "#5ff3f0",
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 2,
              borderColor: colors.accent,
              marginBottom: 16,
            }}
          >
            <Text
              style={{
                color: "#000",
                fontWeight: "900",
                fontSize: 20,
                textAlign: "center",
              }}
            >
              {draft.title || localize("List name")}
            </Text>
            <View
              style={{
                position: "absolute",
                bottom: 12,
                alignSelf: "center",
                paddingHorizontal: 14,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: "#ffffffee",
              }}
            >
              <Text
                style={{
                  color: "#000",
                  fontWeight: "700",
                  fontSize: 12,
                }}
              >
                {localize("Customize")}
              </Text>
            </View>
          </View>

          <Text style={[styles.settingLabel, { color: colors.text }]}>
            {localize("Name")}
          </Text>
          <TextInput
            value={draft.title}
            onChangeText={(t) => update({ title: t })}
            placeholder={localize("Name of the list")}
            placeholderTextColor={colors.textMute}
            style={[
              styles.input,
              {
                borderColor: colors.line,
                backgroundColor: colors.surfaceElev,
                color: colors.text,
                fontSize: 14,
              },
            ]}
          />

          <Pressable onPress={() => {}} style={{ marginTop: 10, marginBottom: 4 }}>
            <Text
              style={{
                color: colors.accent,
                fontWeight: "600",
                fontSize: 13,
              }}
            >
              {localize("+ Add a description")}
            </Text>
          </Pressable>
          <TextInput
            value={draft.description}
            onChangeText={(t) => update({ description: t })}
            placeholder={localize("Describe the mood, music, vibe…")}
            placeholderTextColor={colors.textMute}
            style={[
              styles.input,
              {
                borderColor: colors.line,
                backgroundColor: colors.surfaceElev,
                color: colors.text,
                height: 80,
                textAlignVertical: "top",
                fontSize: 14,
              },
            ]}
            multiline
          />

          <Text
            style={{
              color: colors.textDim,
              fontWeight: "700",
              marginTop: 18,
              marginBottom: 6,
              fontSize: 13,
            }}
          >
            {localize("Preferences")}
          </Text>

          <View
            style={[
              styles.settingRow,
              {
                borderColor: colors.line,
                paddingHorizontal: 0,
              },
            ]}
          >
            <View style={{ paddingHorizontal: 16, flex: 1 }}>
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                {localize("Collaborative")}
              </Text>
              <Text
                style={{
                  color: colors.textMute,
                  marginTop: 4,
                  fontSize: 11,
                }}
              >
                {localize("Let your friends add clubs to this list.")}
              </Text>
            </View>
            <Switch
              value={draft.collaborative}
              onValueChange={(v) => update({ collaborative: v })}
              thumbColor={draft.collaborative ? colors.accent : undefined}
            />
          </View>

          <View
            style={[
              styles.settingRow,
              {
                borderColor: colors.line,
                paddingHorizontal: 0,
              },
            ]}
          >
            <View style={{ paddingHorizontal: 16, flex: 1 }}>
              <Text style={[styles.settingLabel, { color: colors.text }]}>
                {localize("Private")}
              </Text>
              <Text
                style={{
                  color: colors.textMute,
                  marginTop: 4,
                  fontSize: 11,
                }}
              >
                {localize("Only you can see this list.")}
              </Text>
            </View>
            <Switch
              value={draft.private}
              onValueChange={(v) => update({ private: v })}
              thumbColor={draft.private ? colors.accent : undefined}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

/* =============================================================================
   PROFILE SCREEN
============================================================================= */
type InnerTab = "Posts" | "Activity" | "Reviews" | "Lists";
type ListsViewMode = "overview" | "detail";
type ListSort = "my" | "global" | "az";

/** Normalisation d'un club, alignée avec firebase/lists.ts */
function normalizeClubFromSnapshot(c: any): ClubEntry {
  return {
    id: c.id ?? c.placeId ?? "unknown",
    placeId: c.placeId ?? c.id ?? "unknown",
    name: c.name ?? "Unknown club",
    city: c.city ?? "",
    image: c.image ?? "",
    myRating:
      typeof c.myRating === "number" && !isNaN(c.myRating) ? c.myRating : 0,
    globalRating:
      typeof c.globalRating === "number" && !isNaN(c.globalRating)
        ? c.globalRating
        : 0,
  };
}

/**
 * Normalise les listes venant de Firestore et injecte les 2 listes par défaut
 */
function normalizeSnapshotLists(rawLists: any[]): ClubList[] {
  const normalized: ClubList[] = rawLists.map((l: any) => {
    const clubsArray: any[] = Array.isArray(l?.clubs) ? l.clubs : [];
    const clubs: ClubEntry[] = clubsArray.map((c: any) =>
      normalizeClubFromSnapshot(c)
    );

    const kind =
      l.kind === "visited" || l.kind === "todo" ? l.kind : undefined;

    return {
      id: String(l.id ?? `list_${Date.now()}`),
      title: String(l.title ?? "Untitled list"),
      description: String(l.description ?? ""),
      collaborative: !!l.collaborative,
      private: !!l.private,
      kind,
      clubs,
    };
  });

  const ids = new Set(normalized.map((l) => l.id));

  const defaultLists: ClubList[] = [
    {
      id: "default_visited",
      title: "Clubs",
      description: "Clubs you've been to",
      collaborative: false,
      private: false,
      kind: "visited",
      clubs: [],
    },
    {
      id: "default_todo",
      title: "To do list",
      description: "Clubs you want to try",
      collaborative: false,
      private: false,
      kind: "todo",
      clubs: [],
    },
  ];

  const missingDefaults = defaultLists.filter((d) => !ids.has(d.id));

  return [...missingDefaults, ...normalized];
}

export default function ProfileNightAdvisor() {
  const { colors, mode, setMode } = useTheme();
  const { language, setLanguage: setAppLanguage, t, translateLiteral } =
    useLanguage();
  const localize = useCallback(
    (value: string) => translateLiteral(value),
    [translateLiteral]
  );
  const formatClubCount = useCallback(
    (count: number) => {
      const noun =
        count === 1
          ? t("profile.lists.clubSingular", "club")
          : t("profile.lists.clubPlural", "clubs");
      return `${count} ${noun}`;
    },
    [t]
  );

  const router = useRouter();

  const [authUser, setAuthUser] = useState<FirebaseUser | null>(
    () => auth.currentUser
  );

  const [openSettings, setOpenSettings] = useState(false);
  const [openEdit, setOpenEdit] = useState(false);
  const [openCreateList, setOpenCreateList] = useState(false);

  const [user, setUser] = useState<UserProfileState>(EMPTY_USER);
  const [accountSettings, setAccountSettings] =
    useState<AccountSettingsState>(DEFAULT_ACCOUNT_SETTINGS);
  const [refreshing, setRefreshing] = useState(false);

  const [innerTab, setInnerTab] = useState<InnerTab>("Posts");

  const [reviewSort, setReviewSort] = useState<ReviewSort>("Recent");
  const [openSort, setOpenSort] = useState(false);

  const [lists, setLists] = useState<ClubList[]>([]);
  const [listsMode, setListsMode] = useState<ListsViewMode>("overview");
  const [activeList, setActiveList] = useState<ClubList | null>(null);
  const [listSort, setListSort] = useState<ListSort>("my");

  const [userId, setUserId] = useState<string | null>(null);

  // Favorites (list of placeIds) + details (Google Places)
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [favoriteDocMeta, setFavoriteDocMeta] = useState<
    FavoriteClubPreview[]
  >([]);
  const [favoriteClubs, setFavoriteClubs] = useState<FavoriteClubPreview[]>(
    []
  );

  /* ---------------------- LIVE FAVORITES UPDATE ---------------------- */
useEffect(() => {
  const sub = DeviceEventEmitter.addListener("na_global_update", () => {
    // Force refresh: Firestore snapshot already updates favoriteIds,
    // mais on rappelle le fetch Google Places pour une maj instantanée.
    if (favoriteIds.length > 0) {
      setFavoriteIds([...favoriteIds]);
    }
  });

  return () => sub.remove();
}, [favoriteIds]);

  // Posts & saved posts
  const [publications, setPublications] = useState<ProfilePost[]>([]);
  const [savedPostIds, setSavedPostIds] = useState<string[]>([]); // encore là si tu l'utilises autre part
  const [savedPublications, setSavedPublications] = useState<ProfilePost[]>([]);

  // Activity & Reviews
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [userReviews, setUserReviews] = useState<UserReview[]>([]);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const persistAccountSettings = useCallback(
    async (
      next: AccountSettingsState,
      prev: AccountSettingsState
    ) => {
      if (!userId) {
        return;
      }
      try {
        await setDoc(
          doc(db, "users", userId),
          {
            settings: {
              pushNotifications: next.pushNotifications,
              emailNotifications: next.emailNotifications,
            },
            privateProfile: next.privateProfile,
          },
          { merge: true }
        );
      } catch (e) {
        console.log("account settings update error", e);
        Alert.alert(
          "NightAdvisor",
          "Could not update your settings. Please try again."
        );
        setAccountSettings(prev);
      }
    },
    [userId]
  );

  const applyAccountSettings = useCallback(
    (partial: Partial<AccountSettingsState>) => {
      setAccountSettings((prev) => {
        const next = { ...prev, ...partial };
        persistAccountSettings(next, prev);
        return next;
      });
    },
    [persistAccountSettings]
  );

  const requestAccountSettingsChange = useCallback(
    (partial: Partial<AccountSettingsState>) => {
      if (!authUser) {
        Alert.alert(
          "NightAdvisor",
          localize("Log in to change privacy or notification settings.")
        );
        return;
      }
      applyAccountSettings(partial);
    },
    [authUser, applyAccountSettings]
  );

  useEffect(() => {
    if (!userId) {
      setAccountSettings(DEFAULT_ACCOUNT_SETTINGS);
    }
  }, [userId]);

  /* ------------------------------ AUTH ------------------------------ */
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (fbUser) => {
      setAuthUser(fbUser);
      (async () => {
        let uid: string | null = null;

        if (fbUser) {
          uid = fbUser.uid;
        } else if (AsyncStorageAny) {
          let localId = await AsyncStorageAny.getItem("na_device_id");
          if (!localId) {
            localId = `user_${Date.now().toString(36)}_${Math.random()
              .toString(36)
              .slice(2)}`;
            await AsyncStorageAny.setItem("na_device_id", localId);
          }
          uid = localId;
        }

        setUserId(uid);
      })().catch((e) => console.log("auth/device init error (profile)", e));
    });

    return () => unsubAuth();
  }, []);

  /* ------------------------------ SNAPSHOT LISTS ------------------------------ */
  useEffect(() => {
    if (!userId) return;

    const ref = doc(db, "userLists", userId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setLists([]);
          return;
        }
        const data = snap.data() as any;
        const raw = Array.isArray(data.lists) ? data.lists : [];
        setLists(normalizeSnapshotLists(raw));
      },
      (err) => {
        console.log("userLists snapshot error", err);
      }
    );

    return () => unsub();
  }, [userId]);

  /* ------------------------------ SNAPSHOT USER (profil + favoris + saved) --- */
  useEffect(() => {
    if (!userId) return;

    const ref = doc(db, "users", userId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) {
          setFavoriteIds([]);
          setFavoriteDocMeta([]);
          setFavoriteClubs([]);
          setSavedPostIds([]); // garde pour compat éventuelle
          setUser(EMPTY_USER);
          setAccountSettings(DEFAULT_ACCOUNT_SETTINGS);
          return;
        }
        const data = snap.data() as any;
        const settingsData =
          data && typeof data.settings === "object" && data.settings
            ? (data.settings as any)
            : {};
        setAccountSettings({
          pushNotifications:
            typeof settingsData.pushNotifications === "boolean"
              ? settingsData.pushNotifications
              : DEFAULT_ACCOUNT_SETTINGS.pushNotifications,
          emailNotifications:
            typeof settingsData.emailNotifications === "boolean"
              ? settingsData.emailNotifications
              : DEFAULT_ACCOUNT_SETTINGS.emailNotifications,
          privateProfile:
            typeof data.privateProfile === "boolean"
              ? data.privateProfile
              : typeof settingsData.privateProfile === "boolean"
              ? settingsData.privateProfile
              : DEFAULT_ACCOUNT_SETTINGS.privateProfile,
        });

        // favorites : on garde seulement les 3 derniers (max 3 favoris affichés)
        const favArr = Array.isArray(data.favorites)
          ? (data.favorites as string[])
          : [];
        const lastThree = favArr.slice(-3);
        setFavoriteIds(lastThree);
        setFavoriteDocMeta(sanitizeFavoriteClubs(data.favoriteClubs));

        // ancien système basé sur un array d'ids → on garde si jamais tu l'utilises encore
        setSavedPostIds(
          Array.isArray(data.savedPosts) ? (data.savedPosts as string[]) : []
        );

        const links: ProfileLink[] = Array.isArray(data.links)
          ? data.links.map((l: any, idx: number) => ({
              id: String(l.id ?? `link_${idx}`),
              label: String(l.label ?? ""),
              url: String(l.url ?? ""),
            }))
          : [];

        setUser((prev) => ({
          ...prev,
          username: data.username ?? prev.username ?? "",
          display: data.displayName ?? data.display ?? prev.display ?? "",
          avatar: data.avatarUrl ?? prev.avatar ?? "",
          location: data.location ?? prev.location ?? "",
          pronouns: data.pronouns ?? prev.pronouns ?? "",
          bio: data.bio ?? prev.bio ?? "",
          stats: {
            followers: data.stats?.followers ?? 0,
            following: data.stats?.following ?? 0,
          },
          links,
        }));
      },
      (err) => {
        console.log("users snapshot error", err);
      }
    );

    return () => unsub();
  }, [userId]);

  /* ------------------------------ SNAPSHOT ACTIVITY ------------------------------ */
  useEffect(() => {
    if (!userId) return;

    const ref = collection(db, "activity", userId, "items");
    const q = query(ref, orderBy("createdAt", "desc"), limit(30));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const arr: ActivityItem[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as any;
          const type = d.type as
            | "favorite"
            | "visited"
            | "rating"
            | "review"
            | "list-add";
          let text = "";
          let icon: keyof typeof Ionicons.glyphMap = "flash-outline";

          const displayClub =
            typeof d.clubName === "string" && d.clubName.trim().length > 0
              ? d.clubName
              : localize("a club");

          if (type === "favorite") {
            icon = "heart-outline";
            text = fillTemplate(
              t(
                "profile.activity.addedFavorite",
                "Added {{club}} to favorites"
              ),
              { club: displayClub }
            );
          } else if (type === "visited") {
            icon = "location-outline";
            text = fillTemplate(
              t("profile.activity.checkedIn", "Checked in at {{club}}"),
              { club: displayClub }
            );
          } else if (type === "rating") {
            icon = "star";
            text = fillTemplate(
              t("profile.activity.rated", "Rated {{club}} ({{rating}}★)"),
              { club: displayClub, rating: d.rating ?? "?" }
            );
          } else if (type === "review") {
            icon = "chatbubble-outline";
            text = fillTemplate(
              t("profile.activity.reviewed", "Reviewed {{club}}"),
              { club: displayClub }
            );
          } else if (type === "list-add") {
            icon = "bookmark-outline";
            text = fillTemplate(
              t(
                "profile.activity.addedToList",
                "Added {{club}} to a list"
              ),
              { club: displayClub }
            );
          }

          const createdAt = d.createdAt?.toMillis
            ? d.createdAt.toMillis()
            : Date.now();

          const ago = "Recently";

          arr.push({
            id: docSnap.id,
            text,
            ago,
            icon,
          });
        });
        setActivities(arr);
      },
      (err) => {
        console.log("activity snapshot error", err);
      }
    );

    return () => unsub();
  }, [userId]);

  /* ------------------------------ SNAPSHOT REVIEWS ------------------------------ */
  useEffect(() => {
    if (!userId) return;

    const ref = collection(db, "userReviews", userId, "items");
    const q = query(ref, orderBy("createdAt", "desc"));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const arr: UserReview[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as any;
          const createdAt = d.createdAt?.toMillis
            ? d.createdAt.toMillis()
            : Date.now();
          arr.push({
            id: docSnap.id,
            club: d.clubName ?? "Unknown club",
            city: d.city ?? "",
            stars: typeof d.rating === "number" ? d.rating : 0,
            text: d.text ?? "",
            createdAt,
          });
        });
        setUserReviews(arr);
      },
      (err) => {
        console.log("userReviews snapshot error", err);
      }
    );

    return () => unsub();
  }, [userId]);

  /* ------------------------------ POSTS (de l'utilisateur) ------- */
  useEffect(() => {
    if (!userId) return;

    const ref = collection(db, "posts");
    const q = query(ref, orderBy("createdAt", "desc"), limit(80));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const arr: ProfilePost[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as any;
          const owner = d.userId ?? d.authorId;
          if (!owner || owner !== userId) return;

          const createdAt = d.createdAt?.toMillis
            ? d.createdAt.toMillis()
            : Date.now();
          const imageUrl =
            d.mediaUrl || d.imageUrl || d.image || d.photoUrl || "";
          if (!imageUrl) return;

          arr.push({
            id: docSnap.id,
            imageUrl,
            caption: d.caption || "",
            createdAt,
          });
        });
        setPublications(arr);
      },
      (err) => {
        console.log("publications snapshot error", err);
      }
    );

    return () => unsub();
  }, [userId]);

  /* ------------------------------ SAVED POSTS (subcollection) ----------------- */
  useEffect(() => {
    if (!userId) {
      setSavedPublications([]);
      return;
    }

    const ref = collection(db, "users", userId, "savedPosts");

    const unsub = onSnapshot(
      ref,
      (snap) => {
        const out: ProfilePost[] = [];
        snap.forEach((docSnap) => {
          const d = docSnap.data() as any;
          const createdAt = d.createdAt?.toMillis
            ? d.createdAt.toMillis()
            : typeof d.createdAt === "number"
            ? d.createdAt
            : Date.now();
          const imageUrl =
            d.mediaUrl || d.imageUrl || d.image || d.photoUrl || "";
          if (!imageUrl) return;
          out.push({
            id: docSnap.id, // = post.id dans index.tsx
            imageUrl,
            caption: d.caption || "",
            createdAt,
          });
        });
        setSavedPublications(out);
      },
      (err) => {
        console.log("savedPosts snapshot error", err);
      }
    );

    return () => unsub();
  }, [userId]);

  /* ------------------------------ FAVORITES DETAILS --------------------------- */
  useEffect(() => {
    if (favoriteIds.length === 0) {
      setFavoriteClubs([]);
      return;
    }

    const docMap = new Map(
      favoriteDocMeta.map((entry) => [entry.id, entry] as const)
    );
    const fromDoc: FavoriteClubPreview[] = [];
    const missing: string[] = [];

    favoriteIds.forEach((id) => {
      const entry = docMap.get(id);
      if (entry) fromDoc.push(entry);
      else missing.push(id);
    });

    setFavoriteClubs(orderFavoriteEntries(fromDoc, favoriteIds));
    if (missing.length === 0) return;

    let cancelled = false;

    const load = async () => {
      const localEntries: FavoriteClubPreview[] = [];
      const remoteQueue: string[] = [];

      missing.forEach((id) => {
        const localClub = LOCAL_CLUB_MAP.get(id);
        if (localClub) {
          localEntries.push({
            id,
            name: localClub.name,
            city: localClub.city || localClub.address || "",
            address: localClub.address || "",
            source: "local",
          });
        } else {
          remoteQueue.push(id);
        }
      });

      const withLocal = orderFavoriteEntries(
        [...fromDoc, ...localEntries],
        favoriteIds
      );
      if (!cancelled) setFavoriteClubs(withLocal);

      if (remoteQueue.length === 0) return;

      if (!GOOGLE_PLACES_API_KEY) {
        if (!cancelled) {
          const fallback = remoteQueue.map((id) => ({
            id,
            name: localize("Favorite club"),
            city: "",
            address: "",
            source: "google",
          }));
          setFavoriteClubs(
            orderFavoriteEntries([...withLocal, ...fallback], favoriteIds)
          );
        }
        return;
      }

      const remoteEntries: FavoriteClubPreview[] = [];
      for (const placeId of remoteQueue) {
        try {
          const fields = "place_id,name,formatted_address";
          const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${encodeURIComponent(
            fields
          )}&key=${GOOGLE_PLACES_API_KEY}`;
          const res = await fetch(url);
          const json = await res.json();
          if (json.status !== "OK") continue;
          const r = json.result;
          remoteEntries.push({
            id: placeId,
            name: r.name || localize("Unknown club"),
            city: r.formatted_address || "",
            address: r.formatted_address || "",
            source: "google",
          });
        } catch (e) {
          console.log("favorite details error", e);
        }
      }

      if (!cancelled) {
        setFavoriteClubs(
          orderFavoriteEntries([...withLocal, ...remoteEntries], favoriteIds)
        );
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [favoriteIds, favoriteDocMeta]);

  /* ------------------------------ RESET LISTS MODE ---------------------------- */
  useEffect(() => {
    if (innerTab !== "Lists") {
      setListsMode("overview");
      setActiveList(null);
    }
  }, [innerTab]);

  /* ------------------------------ SORTED REVIEWS ------------------------------ */
  const sortedReviews = useMemo(() => {
    const arr = [...userReviews];
    switch (reviewSort) {
      case "Highest":
        return arr.sort((a, b) => b.stars - a.stars);
      case "Lowest":
        return arr.sort((a, b) => a.stars - b.stars);
      case "Oldest":
        return arr.sort((a, b) => a.createdAt - b.createdAt);
      default:
        return arr.sort((a, b) => b.createdAt - a.createdAt);
    }
  }, [reviewSort, userReviews]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 600);
  }, []);

  const openNotifications = () =>
    Alert.alert(localize("Notifications"), localize("No new notifications."));
  const shareProfile = async () => {
    try {
      const usernameLabel = user.username || localize("your-username");
      const usernameSlug = user.username || "";
      const template = t(
        "profile.share.message",
        "NightAdvisor • @{{usernameLabel}}\nProfile: https://nightadvisor.app/u/{{usernameSlug}}"
      );
      await Share.share({
        message: fillTemplate(template, {
          usernameLabel,
          usernameSlug,
        }),
      });
    } catch {}
  };

  const handleCreateList = (draft: ListDraft) => {
    if (!userId) {
      Alert.alert(
        "NightAdvisor",
        "You need to be logged in to create lists."
      );
      return;
    }

    const title = draft.title.trim();
    const description = draft.description.trim();

    void createList(userId, {
      title,
      description,
      collaborative: draft.collaborative,
      private: draft.private,
    }).catch((e) => console.log("Error creating list from profile", e));
  };

  const sortedActiveClubs = useMemo(() => {
    if (!activeList) return [];
    const arr = [...(activeList.clubs || [])] as ClubEntry[];
    if (listSort === "my") {
      return arr.sort((a, b) => (b.myRating || 0) - (a.myRating || 0));
    }
    if (listSort === "global") {
      return arr.sort(
        (a, b) => (b.globalRating || 0) - (a.globalRating || 0)
      );
    }
    return arr.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  }, [activeList, listSort]);

  const handleOpenFavorite = useCallback(
    (club: FavoriteClubPreview) => {
      if (!club || !club.id) return;
      if (club.source === "local") {
        router.push({ pathname: "/localClubDetail", params: { localId: club.id } });
      } else {
        router.push({ pathname: "/clubDetail", params: { placeId: club.id } });
      }
    },
    [router]
  );

  const handleRemoveFavorite = useCallback(
    async (placeId: string) => {
      if (!userId) {
        Alert.alert("NightAdvisor", localize("User not ready yet."));
        return;
      }
      if (!favoriteIds.includes(placeId)) return;

      const nextIds = favoriteIds.filter((id) => id !== placeId);
      const metaMap = new Map(
        favoriteDocMeta.map((entry) => [entry.id, entry] as const)
      );
      const nextMeta = nextIds
        .map((id) => metaMap.get(id))
        .filter((entry): entry is FavoriteClubPreview => Boolean(entry));

      setFavoriteIds(nextIds);
      setFavoriteDocMeta(nextMeta);
      setFavoriteClubs((prev) => prev.filter((entry) => entry.id !== placeId));

      try {
        await setDoc(
          doc(db, "users", userId),
          {
            favorites: nextIds,
            favoriteClubs: nextMeta,
          },
          { merge: true }
        );
        DeviceEventEmitter.emit("na_global_update");
      } catch (e) {
        console.log("remove favorite error", e);
      }
    },
    [userId, favoriteIds, favoriteDocMeta]
  );

  /* ------------------------------ DELETE SAVED POST -------------------- */
  const handleDeleteSavedPublication = async (postId: string) => {
    if (!userId) {
      Alert.alert("NightAdvisor", localize("You need to be logged in."));
      return;
    }
    try {
      // 1) supprimer le post globalement → disparaît du Home/Friends pour tout le monde
      await deleteDoc(doc(db, "posts", postId));

      // 2) supprimer l'entrée de sauvegarde pour ce user (users/{uid}/savedPosts/{postId})
      await deleteDoc(doc(db, "users", userId, "savedPosts", postId));

      // 3) MAJ locale
      setSavedPublications((prev) => prev.filter((p) => p.id !== postId));
    } catch (e) {
      console.log("delete saved publication error", e);
      Alert.alert(
        "NightAdvisor",
        localize("Could not delete this post. Please try again.")
      );
    }
  };

  /* ------------------------------ DELETE OWN POST FROM PROFILE -------------- */
  const handleDeleteOwnPost = async (postId: string) => {
    if (!userId) {
      Alert.alert("NightAdvisor", localize("You need to be logged in."));
      return;
    }
    try {
      // remove from posts collection
      await deleteDoc(doc(db, "posts", postId));
      setPublications((prev) => prev.filter((p) => p.id !== postId));

      // si ce post était aussi enregistré → on le retire des savedPosts (subcollection)
      await deleteDoc(doc(db, "users", userId, "savedPosts", postId));
      setSavedPublications((prev) => prev.filter((p) => p.id !== postId));
    } catch (e) {
      console.log("delete own post error", e);
      Alert.alert(
        "NightAdvisor",
        localize("Could not delete this post. Please try again.")
      );
    }
  };

  /* ------------------------------ CHANGE AVATAR ------------------------------ */
  const changeAvatar = async () => {
    if (!userId) {
      Alert.alert("NightAdvisor", localize("You need to be logged in."));
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        "NightAdvisor",
        localize("We need access to your photos to change your avatar.")
      );
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (res.canceled) return;

    const asset = res.assets?.[0];
    if (!asset?.uri) return;

    try {
      setUploadingAvatar(true);
      const url = await uploadUserAvatar(userId, asset.uri);
      await updateUserProfile(userId, { avatarUrl: url });
      setUser((prev) => ({ ...prev, avatar: url }));
    } catch (e) {
      console.log("avatar upload error", e);
      Alert.alert("NightAdvisor", localize("Could not upload your avatar."));
    } finally {
      setUploadingAvatar(false);
    }
  };

  /* ------------------------------ RENDER GRID (posts) ----------------- */
  /* =============================================================================
   INSTAGRAM-STYLE GRID (REPLACES OLD renderPostGrid)
============================================================================= */
const IMG = Dimensions.get("window").width / 3;

const renderPostGrid = (
  items: ProfilePost[],
  onDelete: (id: string) => void
) => {
  if (!items.length) return null;

  return (
    <FlatList
      data={items}
      numColumns={3}
      keyExtractor={(item) => item.id}
      showsVerticalScrollIndicator={false}
      renderItem={({ item, index }) => (
        <ReAnimated.View
          entering={FadeIn.duration(200).delay(index * 40)}
          exiting={FadeOut}
          style={{ width: IMG, height: IMG }}
        >
          <Pressable
            onPress={() => router.push(`/post/${item.id}`)}
            android_ripple={{ color: "#333" }}
            style={{ flex: 1 }}
          >
            <Image
              source={{ uri: item.imageUrl }}
              style={{ width: "100%", height: "100%", backgroundColor: "#111" }}
              resizeMode="cover"
            />
          </Pressable>

          <Pressable
            onPress={() =>
              Alert.alert(
                localize("Delete"),
                localize("This will permanently delete the post."),
                [
                  { text: localize("Cancel"), style: "cancel" },
                  {
                    text: localize("Delete"),
                    style: "destructive",
                    onPress: () => onDelete(item.id),
                  },
                ]
              )
            }
            style={{
              position: "absolute",
              top: 6,
              right: 6,
              backgroundColor: "rgba(0,0,0,0.55)",
              padding: 5,
              borderRadius: 999,
            }}
          >
            <Ionicons name="trash-outline" size={14} color="#fff" />
          </Pressable>
        </ReAnimated.View>
      )}
    />
  );
};


  /* ------------------------------ RENDER ------------------------------ */
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      {/* TOP BAR */}
      <TopBar
        colors={colors}
        username={user.username}
        onOpenSettings={() => setOpenSettings(true)}
        onNotif={openNotifications}
        localize={localize}
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.textMute}
          />
        }
        contentContainerStyle={{ paddingBottom: 110 }}
      >
        {/* HEADER */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 16,
            paddingTop: 6,
          }}
        >
          <Pressable onPress={changeAvatar} hitSlop={10}>
            <View>
              <Image
                source={
                  user.avatar
                    ? { uri: user.avatar }
                    : require("../../assets/images/avatar-placeholder.png")
                }
                style={styles.avatarLg}
              />
              {uploadingAvatar && (
                <View
                  style={{
                    ...StyleSheet.absoluteFillObject,
                    backgroundColor: "#0006",
                    justifyContent: "center",
                    alignItems: "center",
                    borderRadius: 30,
                  }}
                >
                  <Text
                    style={{
                      color: "#fff",
                      fontSize: 10,
                      fontWeight: "600",
                    }}
                  >
                    {localize("Upload…")}
                  </Text>
                </View>
              )}
            </View>
          </Pressable>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text
              style={[
                styles.displayName,
                { color: colors.text, fontSize: 20 },
              ]}
            >
              {user.display || localize("Add your name")}
            </Text>
            <Text style={{ color: colors.textMute, fontSize: 13 }}>
              @{user.username || localize("username")}
            </Text>
            <View style={styles.locRow}>
              <Ionicons
                name="location-outline"
                size={14}
                color={colors.textMute}
              />
              <Text style={{ color: colors.textMute, fontSize: 13 }}>
                {user.location || localize("Add your city")}
              </Text>
            </View>
            <Text
              style={{ color: colors.textDim, marginTop: 4, fontSize: 13 }}
            >
              {fillTemplate(
                t("profile.stats.followers", "{{count}} followers"),
                { count: user.stats.followers }
              )}{" "}
              —{" "}
              {fillTemplate(
                t("profile.stats.following", "{{count}} following"),
                { count: user.stats.following }
              )}
            </Text>
          </View>
          <Pressable onPress={shareProfile} hitSlop={10}>
            <Ionicons name="share-outline" size={18} color={colors.text} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => router.push("/tickets")}
          style={{
            marginHorizontal: 16,
            marginTop: 16,
            padding: 16,
            borderRadius: 18,
            backgroundColor: colors.surfaceElev,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.line,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
          }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: colors.accent + "22",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="qr-code-outline" size={22} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: colors.text,
                fontSize: 16,
                fontWeight: "800",
              }}
            >
              {t("profile.tickets.title", "My tickets")}
            </Text>
            <Text style={{ color: colors.textDim }}>
              {t(
                "profile.tickets.subtitle",
                "Find all your presales and QR codes in one place."
              )}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
        </Pressable>

        {/* LINKS */}
        {user.links.length > 0 && (
          <>
            <View style={{ height: 10 }} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{
                paddingHorizontal: 16,
                paddingBottom: 2,
              }}
            >
              {user.links.map((link) => (
                <Pressable
                  key={link.id}
                  onPress={() => {
                    if (!link.url) return;
                    Linking.openURL(link.url).catch(() =>
                      Alert.alert(
                        "NightAdvisor",
                        localize("Cannot open this link.")
                      )
                    );
                  }}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: colors.surfaceElev,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.line,
                    marginRight: 8,
                    flexDirection: "row",
                    alignItems: "center",
                  }}
                >
                  <Ionicons
                    name="link-outline"
                    size={14}
                    color={colors.textDim}
                  />
                  <Text
                    style={{
                      color: colors.text,
                      marginLeft: 6,
                      fontSize: 12,
                      fontWeight: "600",
                    }}
                  >
                    {link.label || link.url}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}

        <View style={{ height: 10 }} />
        <Divider colors={colors} />
        <View style={{ height: 8 }} />

        {/* BIO */}
        <View style={{ paddingHorizontal: 16 }}>
          <SectionTitle colors={colors}>Biography</SectionTitle>
          <Text
            style={{
              color: colors.textDim,
              marginTop: 6,
              lineHeight: 19,
              fontSize: 13,
            }}
          >
            {user.bio || localize("Add a short bio to present yourself.")}
          </Text>
        </View>

        <View style={{ height: 16 }} />
        <Divider colors={colors} />
        <View style={{ height: 10 }} />

        {/* FAVORITES */}
        <View>
          <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
            <SectionTitle colors={colors}>Favorites</SectionTitle>
          </View>

          {favoriteClubs.length === 0 ? (
            <Text
              style={{
                color: colors.textMute,
                fontSize: 13,
                paddingHorizontal: 16,
                marginBottom: 4,
              }}
            >
              {localize("No favorites yet. Add some from the Search tab ✨")}
            </Text>
          ) : null}

          <FlatList
            data={favoriteClubs}
            keyExtractor={(i) => i.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              paddingHorizontal: 16,
              paddingBottom: 4,
            }}
            ItemSeparatorComponent={() => <View style={{ width: 12 }} />}
            renderItem={({ item }) => (
              <View style={{ width: 160, position: "relative" }}>
                <Pressable
                  onPress={() => handleOpenFavorite(item)}
                  style={{ width: "100%" }}
                >
                  <Image
                    source={getFavoriteImageSource(item)}
                    style={{
                      width: 160,
                      height: 105,
                      borderRadius: 12,
                      backgroundColor: colors.surface,
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      color: colors.text,
                      fontWeight: "700",
                      marginTop: 6,
                      fontSize: 14,
                    }}
                  >
                    {item.name}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: colors.textMute, fontSize: 12 }}
                  >
                    {item.city || item.address || ""}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleRemoveFavorite(item.id)}
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    backgroundColor: "rgba(0,0,0,0.65)",
                    borderRadius: 999,
                    padding: 4,
                  }}
                >
                  <Ionicons name="close" size={14} color="#fff" />
                </Pressable>
              </View>
            )}
          />
        </View>

        <View style={{ height: 16 }} />
        <Divider colors={colors} />
        <View style={{ height: 10 }} />

        {/* INNER TABS */}
        <View
          style={[
            styles.segment,
            {
              backgroundColor: colors.bg,
              borderTopColor: colors.line,
              borderBottomColor: colors.line,
            },
          ]}
        >
          {(
            ["Posts", "Activity", "Reviews", "Lists"] as const
          ).map((t) => {
            const active = innerTab === t;
            return (
              <Pressable
                key={t}
                onPress={() => setInnerTab(t)}
                style={[
                  styles.segmentItem,
                  active && { backgroundColor: colors.surfaceElev },
                ]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    {
                      color: active ? colors.text : colors.textDim,
                    },
                  ]}
                >
                  {localize(t)}
                </Text>
                {active ? (
                  <View
                    style={[
                      styles.segmentUnderline,
                      { backgroundColor: colors.accent },
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {/* TAB CONTENTS */}
        {innerTab === "Posts" && (
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            {publications.length === 0 ? (
              <Text
                style={{
                  color: colors.textMute,
                  fontSize: 13,
                  marginBottom: 8,
                }}
              >
                {localize("No posts yet. Create one from the Home tab.")}
              </Text>
            ) : null}
            {renderPostGrid(publications, handleDeleteOwnPost)}
          </View>
        )}

        {innerTab === "Activity" && (
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            {activities.length === 0 ? (
              <Text
                style={{
                  color: colors.textMute,
                  fontSize: 13,
                }}
              >
                {localize("No activity yet.")}
              </Text>
            ) : (
              activities.map((item, i) => (
                <View key={item.id}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: 10,
                    }}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={colors.textDim}
                    />
                    <Text
                      style={{
                        color: colors.text,
                        marginLeft: 10,
                        fontSize: 14,
                      }}
                    >
                      {item.text}
                    </Text>
                    <View style={{ flex: 1 }} />
                    <Text
                      style={{
                        color: colors.textMute,
                        fontSize: 11,
                      }}
                    >
                      {item.ago}
                    </Text>
                  </View>
                  {i < activities.length - 1 ? (
                    <Divider colors={colors} inset={0} />
                  ) : null}
                </View>
              ))
            )}
          </View>
        )}

        {innerTab === "Reviews" && (
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            {/* Sort button */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginBottom: 10,
              }}
            >
              <Pressable
                onPress={() => setOpenSort(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 999,
                  backgroundColor: colors.surfaceElev,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.line,
                }}
              >
                <Ionicons
                  name="funnel-outline"
                  size={16}
                  color={colors.textDim}
                />
                <Text
                  style={{
                    color: colors.text,
                    fontWeight: "700",
                    marginLeft: 8,
                    fontSize: 13,
                  }}
                >
                  {fillTemplate(
                    t("profile.reviews.sortLabel", "Sort: {{option}}"),
                    { option: localize(reviewSort) }
                  )}
                </Text>
              </Pressable>
              <View style={{ flex: 1 }} />
            </View>

            {sortedReviews.length === 0 ? (
              <Text
                style={{
                  color: colors.textMute,
                  fontSize: 13,
                }}
              >
                {localize(
                  "No reviews yet. Rate and review clubs from their pages."
                )}
              </Text>
            ) : (
              sortedReviews.map((r, i) => (
                <View key={r.id}>
                  <View style={{ paddingVertical: 10 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            color: colors.text,
                            fontWeight: "700",
                            fontSize: 14,
                          }}
                        >
                          {r.club}
                        </Text>
                        <Text
                          style={{ color: colors.textMute, fontSize: 12 }}
                        >
                          {r.city}
                        </Text>
                      </View>
                      <StarRating rating={r.stars} size={14} />
                    </View>
                    <Text
                      style={{
                        color: colors.text,
                        marginTop: 6,
                        lineHeight: 19,
                        fontSize: 13,
                      }}
                    >
                      {r.text}
                    </Text>
                  </View>
                  {i < sortedReviews.length - 1 ? (
                    <Divider colors={colors} inset={0} />
                  ) : null}
                </View>
              ))
            )}
          </View>
        )}

        {innerTab === "Lists" && (
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
            {/* New list button */}
            {listsMode === "overview" && (
              <Pressable
                onPress={() => {
                  if (!userId) {
                    Alert.alert(
                      "NightAdvisor",
                      localize("You need to be logged in to create lists.")
                    );
                    return;
                  }
                  setOpenCreateList(true);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  alignSelf: "flex-start",
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 999,
                  backgroundColor: colors.surfaceElev,
                  borderWidth: StyleSheet.hairlineWidth,
                  borderColor: colors.line,
                  marginBottom: 14,
                }}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={18}
                  color={colors.accent}
                />
                  <Text
                    style={{
                      color: colors.text,
                      fontWeight: "700",
                      marginLeft: 6,
                      fontSize: 13,
                    }}
                  >
                    {localize("New list")}
                  </Text>
              </Pressable>
            )}

            {/* OVERVIEW: list des listes */}
            {listsMode === "overview" && (
              <>
                {lists.length === 0 ? (
                  <Text
                    style={{
                      color: colors.textMute,
                      fontSize: 13,
                      marginBottom: 10,
                    }}
                  >
                    {t(
                      "profile.lists.emptyOverview",
                      "You don't have any list yet. Create one or add clubs from the Search tab."
                    )}
                  </Text>
                ) : null}

                {lists.map((list, idx) => {
                  const clubCount = (list.clubs || []).length;
                  const listTitle = localize(
                    list.title || "Untitled list"
                  );
                  const descriptionText = list.description
                    ? localize(list.description)
                    : null;
                  let subtitle =
                    descriptionText || formatClubCount(clubCount);

                  if (!list.description && (list as any).kind === "visited") {
                    subtitle = `${t(
                      "profile.lists.visitedLabel",
                      "Visited clubs"
                    )} • ${formatClubCount(clubCount)}`;
                  } else if (
                    !list.description &&
                    (list as any).kind === "todo"
                  ) {
                    subtitle = `${t(
                      "profile.lists.todoLabel",
                      "To-do list"
                    )} • ${formatClubCount(clubCount)}`;
                  }

                  return (
                    <View key={list.id} style={{ marginBottom: 10 }}>
                      <Pressable
                        onPress={() => {
                          setActiveList(list);
                          setListsMode("detail");
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          paddingVertical: 10,
                        }}
                      >
                        <View
                          style={{
                            width: 52,
                            height: 52,
                            borderRadius: 14,
                            backgroundColor: colors.surfaceElev,
                            borderWidth: StyleSheet.hairlineWidth,
                            borderColor: colors.line,
                            alignItems: "center",
                            justifyContent: "center",
                            marginRight: 12,
                          }}
                        >
                          <Ionicons
                            name={
                              (list as any).kind === "visited"
                                ? "checkmark-done-outline"
                                : (list as any).kind === "todo"
                                ? "time-outline"
                                : "albums-outline"
                            }
                            size={20}
                            color={colors.textDim}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={{
                              color: colors.text,
                              fontWeight: "800",
                              fontSize: 15,
                            }}
                          >
                            {listTitle}
                          </Text>
                          <Text
                            style={{
                              color: colors.textMute,
                              marginTop: 3,
                              fontSize: 12,
                            }}
                            numberOfLines={1}
                          >
                            {subtitle}
                          </Text>
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={18}
                          color={colors.textMute}
                        />
                      </Pressable>
                      {idx < lists.length - 1 ? (
                        <Divider colors={colors} inset={64} />
                      ) : null}
                    </View>
                  );
                })}
              </>
            )}

            {/* DETAIL: une seule liste */}
            {listsMode === "detail" && activeList && (
              <View style={{ paddingBottom: 12 }}>
                <Pressable
                  onPress={() => {
                    setListsMode("overview");
                    setActiveList(null);
                  }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    marginBottom: 10,
                  }}
                >
                  <Ionicons
                    name="chevron-back"
                    size={18}
                    color={colors.text}
                  />
                  <Text
                    style={{
                      color: colors.text,
                      fontSize: 14,
                      fontWeight: "600",
                      marginLeft: 2,
                    }}
                  >
                    {localize("Back to lists")}
                  </Text>
                </Pressable>

                <Text
                  style={{
                    color: colors.text,
                    fontWeight: "800",
                    fontSize: 18,
                  }}
                >
                  {localize(activeList.title || "Untitled list")}
                </Text>
                {activeList.description ? (
                  <Text
                    style={{
                      color: colors.textMute,
                      marginTop: 4,
                      fontSize: 13,
                    }}
                  >
                    {localize(activeList.description)}
                  </Text>
                ) : null}

                <View
                  style={{
                    flexDirection: "row",
                    marginTop: 8,
                    flexWrap: "wrap",
                  }}
                >
                  {(activeList as any).kind === "visited" && (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: colors.surfaceElev,
                        marginRight: 8,
                        marginBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 11,
                          fontWeight: "600",
                        }}
                      >
                        {localize("Visited")}
                      </Text>
                    </View>
                  )}
                  {(activeList as any).kind === "todo" && (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: colors.surfaceElev,
                        marginRight: 8,
                        marginBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 11,
                          fontWeight: "600",
                        }}
                      >
                        {localize("To do")}
                      </Text>
                    </View>
                  )}
                  {activeList.private && (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: colors.surfaceElev,
                        marginRight: 8,
                        marginBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 11,
                          fontWeight: "600",
                        }}
                      >
                        {localize("Private")}
                      </Text>
                    </View>
                  )}
                  {activeList.collaborative && (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor: colors.surfaceElev,
                        marginRight: 8,
                        marginBottom: 4,
                      }}
                    >
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 11,
                          fontWeight: "600",
                        }}
                      >
                        {localize("Collaborative")}
                      </Text>
                    </View>
                  )}
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: colors.surfaceElev,
                      marginRight: 8,
                      marginBottom: 4,
                    }}
                  >
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 11,
                          fontWeight: "600",
                        }}
                      >
                        {formatClubCount((activeList.clubs || []).length)}
                      </Text>
                    </View>
                </View>

                <View
                  style={{
                    flexDirection: "row",
                    marginTop: 12,
                    marginBottom: 4,
                  }}
                >
                  {(
                    [
                      ["my", "My rating"],
                      ["global", "Global rating"],
                      ["az", "A–Z"],
                    ] as [ListSort, string][]
                  ).map(([value, label]) => {
                    const active = listSort === value;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => setListSort(value)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: active
                            ? colors.surfaceElev
                            : "transparent",
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: colors.line,
                          marginRight: 8,
                        }}
                      >
                        <Text
                          style={{
                            color: active ? colors.text : colors.textDim,
                            fontSize: 12,
                            fontWeight: "700",
                          }}
                        >
                          {localize(label)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View
                  style={{
                    marginTop: 10,
                    flexDirection: "row",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                  }}
                >
                  {sortedActiveClubs.length === 0 && (
                    <Text
                      style={{
                        color: colors.textMute,
                        fontSize: 13,
                        marginTop: 8,
                      }}
                    >
                      {localize("No clubs in this list yet.")}
                    </Text>
                  )}

                  {sortedActiveClubs.map((club) => (
                    <Pressable
                      key={club.id}
                      onPress={() =>
                        Alert.alert(
                          club.name || localize("Club"),
                          club.city || ""
                        )
                      }
                      style={{
                        width: "48%",
                        marginBottom: 14,
                      }}
                    >
                      <Image
                        source={{
                          uri:
                            club.image ||
                            "https://images.unsplash.com/photo-1514512364185-4c2b3b45a4d5?q=80&w=1200&auto=format&fit=crop",
                        }}
                        style={{
                          width: "100%",
                          height: 170,
                          borderRadius: 12,
                          backgroundColor: colors.surfaceElev,
                        }}
                      />
                      <Text
                        style={{
                          color: colors.text,
                          fontWeight: "700",
                          marginTop: 6,
                          fontSize: 14,
                        }}
                        numberOfLines={1}
                      >
                        {club.name}
                      </Text>
                      <Text
                        style={{
                          color: colors.textMute,
                          fontSize: 12,
                        }}
                        numberOfLines={1}
                      >
                        {club.city}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          marginTop: 4,
                        }}
                      >
                        <Text
                          style={{
                            color: colors.textMute,
                            fontSize: 11,
                            marginRight: 4,
                          }}
                        >
                          {localize("My")}
                        </Text>
                        <StarRating rating={club.myRating || 0} size={12} />
                      </View>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          marginTop: 2,
                        }}
                      >
                        <Text
                          style={{
                            color: colors.textMute,
                            fontSize: 11,
                            marginRight: 4,
                          }}
                        >
                          {localize("Global")}
                        </Text>
                        <StarRating
                          rating={club.globalRating || 0}
                          size={11}
                        />
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* SORT MODAL */}
      <ReviewSortModal
        open={openSort}
        onClose={() => setOpenSort(false)}
        colors={colors}
        current={reviewSort}
        onPick={setReviewSort}
        localize={localize}
      />

      {/* SETTINGS */}
      <SettingsModal
        open={openSettings}
        onClose={() => setOpenSettings(false)}
        colors={colors}
        mode={mode}
        setMode={setMode}
        onOpenEdit={() => {
          setOpenSettings(false);
          setTimeout(() => setOpenEdit(true), 80);
        }}
        savedPublications={savedPublications}
        onDeleteSaved={handleDeleteSavedPublication}
        username={user.username}
        displayName={user.display}
        email={authUser?.email}
        onShareProfile={shareProfile}
        settings={accountSettings}
        onChangeSettings={requestAccountSettingsChange}
        isAuthenticated={!!authUser}
        language={language}
        onSelectLanguage={setAppLanguage}
        localize={localize}
        t={t}
      />

      {/* EDIT PROFILE */}
      <EditProfileModal
        open={openEdit}
        onClose={() => setOpenEdit(false)}
        colors={colors}
        initialValue={{
          display: user.display,
          location: user.location,
          pronouns: user.pronouns,
          bio: user.bio,
          avatar: user.avatar,
          links: user.links,
        }}
      onSave={async (v) => {
        if (!userId) {
          Alert.alert(
            "NightAdvisor",
            localize("You need to be logged in to edit your profile.")
          );
          return;
        }
          await updateUserProfile(userId, {
            displayName: v.display,
            location: v.location,
            pronouns: v.pronouns,
            bio: v.bio,
            avatarUrl: v.avatar,
            links: v.links,
          });
          setUser((u) => ({
            ...u,
            display: v.display,
            location: v.location,
            pronouns: v.pronouns,
            bio: v.bio,
            avatar: v.avatar || u.avatar,
            links: v.links,
          }));
          setOpenEdit(false);
        }}
        localize={localize}
      />

      {/* CREATE LIST */}
      <CreateListModal
        open={openCreateList}
        onClose={() => setOpenCreateList(false)}
        colors={colors}
        onCreate={handleCreateList}
        localize={localize}
      />
    </SafeAreaView>
  );
}

/* =============================================================================
   STYLES
============================================================================= */
const styles = StyleSheet.create({
  root: { flex: 1 },

  // Top bar
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "android" ? 10 : 0,
    paddingBottom: 6,
  },
  topIcon: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  topTitle: {
    flex: 1,
    fontWeight: "800",
    fontSize: 18,
    textAlign: "center",
  },

  // Segmented (inner tabs)
  segment: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  segmentItem: { flex: 1, alignItems: "center", paddingVertical: 10 },
  segmentLabel: { fontWeight: "700", fontSize: 14 },
  segmentUnderline: { marginTop: 5, width: 30, height: 3, borderRadius: 3 },

  // Header
  avatarLg: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#222",
  },
  displayName: { fontWeight: "800", fontSize: 18 },
  locRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 6,
  },

  // Settings / Edit styles
  sheetWrap: { flex: 1, backgroundColor: "#0008", justifyContent: "flex-end" },
  sheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    maxHeight: "92%",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: {
    fontWeight: "800",
    fontSize: 15,
    flex: 1,
    textAlign: "center",
  },
  infoCard: {
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },

  // Settings rows / inputs
  settingRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 10,
  },
  settingLabel: { fontWeight: "700", fontSize: 14 },
  themeRow: {
    marginHorizontal: 16,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  themeOptions: {
    flexDirection: "row",
    marginTop: 12,
  },
  themePill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    marginTop: 6,
  },

  // Sort modal
  sortBackdrop: {
    flex: 1,
    backgroundColor: "#0009",
    justifyContent: "flex-end",
    padding: 16,
  },
  sortCard: {
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
