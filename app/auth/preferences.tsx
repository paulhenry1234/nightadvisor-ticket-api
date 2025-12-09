// app/auth/preferences.tsx
import { useRouter } from "expo-router";
import { Dispatch, SetStateAction, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { doc, setDoc } from "firebase/firestore";
import { auth, db } from "../../firebase/firebaseConfig";
import { useAuth } from "../context/AuthProvider";
import {
  combineForYouPrefs,
  persistForYouPrefs,
  questionnaireToPrefs,
  readLocalForYouPrefs,
} from "../data/forYouPreferences";

const CLUB_STYLES = [
  "Hip-Hop",
  "House",
  "Techno",
  "Afrobeat",
  "Open-format",
  "Latin",
  "R&B",
  "Disco",
];

const CROWD_VIBES = [
  "Fashion crowd",
  "Bottle service",
  "Creative",
  "Students",
  "Locals only",
  "Tourists welcome",
  "Queer-friendly",
  "VIP heavy",
];

const NIGHT_GOALS = [
  "Late-night dancing",
  "Networking",
  "Date night",
  "Birthday bash",
  "Live music",
  "Chill lounge",
  "Festival energy",
  "Exclusive events",
];

const TogglePill = ({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress(): void;
}) => (
  <Pressable
    onPress={onPress}
    style={[
      styles.pill,
      {
        backgroundColor: active ? "#8A2BE2" : "#191624",
        borderColor: active ? "#8A2BE2" : "#2B2740",
      },
    ]}
  >
    <Text
      style={{
        color: active ? "#fff" : "#D0CCE8",
        fontWeight: "600",
        fontSize: 13,
      }}
    >
      {label}
    </Text>
  </Pressable>
);

export default function PreferencesSurvey() {
  const router = useRouter();
  const { user } = useAuth();
  const [clubStyles, setClubStyles] = useState<string[]>([]);
  const [crowdVibes, setCrowdVibes] = useState<string[]>([]);
  const [nightGoals, setNightGoals] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  type ListSetter = Dispatch<SetStateAction<string[]>>;

  const toggleValue =
    (setter: ListSetter, value: string) => () =>
      setter((prev) =>
        prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value]
      );

  const userId = user?.uid ?? auth.currentUser?.uid;

  const handleComplete = async (payload?: {
    clubStyles: string[];
    crowdVibes: string[];
    nightGoals: string[];
  }) => {
    if (!userId) {
      router.replace("/auth/login");
      return;
    }
    const answers =
      payload ?? {
        clubStyles,
        crowdVibes,
        nightGoals,
      };
    try {
      setSaving(true);
      await setDoc(
        doc(db, "users", userId),
        {
          preferences: answers,
          questionnaireCompleted: true,
        },
        { merge: true }
      );
      const localPrefs = await readLocalForYouPrefs();
      const quizPrefs = questionnaireToPrefs(answers);
      const mergedPrefs = combineForYouPrefs(localPrefs, quizPrefs);
      await persistForYouPrefs(mergedPrefs, userId);
      router.replace("/(tabs)");
    } catch (err) {
      console.log("preferences save error", err);
      Alert.alert("NightAdvisor", "Could not save your preferences. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (!userId) {
    return (
      <SafeAreaView style={[styles.container, { justifyContent: "center" }]}>
        <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700", textAlign: "center" }}>
          Looks like you're signed out.
        </Text>
        <Pressable
          onPress={() => router.replace("/auth/login")}
          style={[styles.primaryButton, { marginTop: 24 }]}
        >
          <Text style={styles.primaryLabel}>Return to login</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.kicker}>Tell us more</Text>
        <Text style={styles.title}>Curate your nights</Text>
        <Text style={styles.subtitle}>
          Pick what you vibe with. This helps us recommend the right clubs, drops and people.
        </Text>

        <Section label="What kind of clubs are you into?">
          <View style={styles.pillWrap}>
            {CLUB_STYLES.map((entry) => (
              <TogglePill
                key={entry}
                label={entry}
                active={clubStyles.includes(entry)}
                onPress={toggleValue(setClubStyles, entry)}
              />
            ))}
          </View>
        </Section>

        <Section label="Who do you want to party with?">
          <View style={styles.pillWrap}>
            {CROWD_VIBES.map((entry) => (
              <TogglePill
                key={entry}
                label={entry}
                active={crowdVibes.includes(entry)}
                onPress={toggleValue(setCrowdVibes, entry)}
              />
            ))}
          </View>
        </Section>

        <Section label="Your goals for a night out?">
          <View style={styles.pillWrap}>
            {NIGHT_GOALS.map((entry) => (
              <TogglePill
                key={entry}
                label={entry}
                active={nightGoals.includes(entry)}
                onPress={toggleValue(setNightGoals, entry)}
              />
            ))}
          </View>
        </Section>

        <View style={{ marginTop: 24, gap: 12 }}>
          <Pressable
            onPress={() =>
              handleComplete({
                clubStyles,
                crowdVibes,
                nightGoals,
              })
            }
            style={[styles.primaryButton, saving && { opacity: 0.7 }]}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryLabel}>Save preferences</Text>
            )}
          </Pressable>
          <Pressable
            onPress={() =>
              handleComplete({
                clubStyles: [],
                crowdVibes: [],
                nightGoals: [],
              })
            }
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryLabel}>Skip for now</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const Section = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={{ marginTop: 30 }}>
    <Text style={styles.sectionLabel}>{label}</Text>
    {children}
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050307",
    padding: 24,
  },
  kicker: { color: "#A98EFF", fontSize: 12, letterSpacing: 1, marginBottom: 8 },
  title: { color: "#fff", fontSize: 30, fontWeight: "900" },
  subtitle: {
    color: "#8F8FA6",
    fontSize: 14,
    marginTop: 8,
    lineHeight: 20,
  },
  sectionLabel: {
    color: "#D5D1EE",
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 12,
  },
  pillWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginHorizontal: -4,
  },
  pill: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    marginHorizontal: 4,
    marginBottom: 10,
  },
  primaryButton: {
    backgroundColor: "#8A2BE2",
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
  },
  primaryLabel: { color: "#fff", fontSize: 16, fontWeight: "700" },
  secondaryButton: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#2C2642",
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  secondaryLabel: { color: "#D0CCE8", fontSize: 14, fontWeight: "600" },
});
