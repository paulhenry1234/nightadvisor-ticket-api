// app/profile/editProfile.tsx
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import * as ImagePicker from "expo-image-picker";

import {
  doc,
  getDoc,
  setDoc
} from "firebase/firestore";
import { auth, db } from "../firebase/firebaseConfig";
import { uploadUserAvatar } from "../firebase/storage";

const COLORS = {
  bg: "#0B0B0E",
  surface: "#151519",
  accent: "#8A2BE2",
  text: "#FFFFFF",
  textDim: "#9CA3AF",
  line: "#222",
};

export default function EditProfileModal({
  visible,
  onClose,
  onSaved,
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const uid = auth.currentUser?.uid;

  const [loading, setLoading] = useState(false);

  const [avatar, setAvatar] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [gender, setGender] = useState("");
  const [birthday, setBirthday] = useState("");

  /* ------------------------------------------------------ */
  /*                   LOAD USER DATA                       */
  /* ------------------------------------------------------ */
  useEffect(() => {
    if (!uid) return;
    if (!visible) return;

    (async () => {
      const ref = doc(db, "users", uid);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        setAvatar(data.avatar || "");
        setDisplayName(data.displayName || "");
        setUsername(data.username || "");
        setBio(data.bio || "");
        setCity(data.city || "");
        setGender(data.gender || "");
        setBirthday(data.birthday || "");
      }
    })();
  }, [uid, visible]);

  /* ------------------------------------------------------ */
  /*                     PICK IMAGE                         */
  /* ------------------------------------------------------ */
  const pickAvatar = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Permission denied", "You need to grant access to your photos.");
        return;
      }

      const res = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (!res.canceled && res.assets.length > 0) {
        setAvatar(res.assets[0].uri);
      }
    } catch (e) {
      console.log("pickAvatar error:", e);
    }
  };

  /* ------------------------------------------------------ */
  /*                    SAVE CHANGES                        */
  /* ------------------------------------------------------ */
  const saveChanges = async () => {
    if (!uid) return;

    try {
      setLoading(true);

      let avatarURL = avatar;

      // Upload avatar if local file
      if (avatar && avatar.startsWith("file")) {
        avatarURL = await uploadUserAvatar(uid, avatar);
      }

      await setDoc(
        doc(db, "users", uid),
        {
          avatar: avatarURL,
          displayName: displayName || "",
          username: username || "",
          bio: bio || "",
          city: city || "",
          gender: gender || "",
          birthday: birthday || "",
          updatedAt: Date.now(),
        },
        { merge: true }
      );

      Alert.alert("Saved!", "Your profile has been updated.");

      onSaved();
      onClose();
    } catch (e) {
      console.log("save profile error:", e);
      Alert.alert("Error", "Unable to save profile.");
    } finally {
      setLoading(false);
    }
  };

  /* ------------------------------------------------------ */

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.safe}>
        {/* HEADER */}
        <View style={styles.header}>
          <Pressable onPress={onClose}>
            <Text style={{ color: COLORS.textDim, fontSize: 14 }}>Cancel</Text>
          </Pressable>

          <Text style={{ color: COLORS.text, fontSize: 16, fontWeight: "800" }}>
            Edit profile
          </Text>

          <Pressable onPress={saveChanges} disabled={loading}>
            <Text
              style={{
                color: COLORS.accent,
                fontSize: 14,
                opacity: loading ? 0.5 : 1,
              }}
            >
              Save
            </Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scroll}>
          {/* AVATAR */}
          <Pressable style={styles.avatarBox} onPress={pickAvatar}>
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} />
            ) : (
              <Ionicons name="camera" size={36} color={COLORS.textDim} />
            )}
          </Pressable>
          <Text style={styles.avatarLabel}>Tap to change photo</Text>

          {/* INPUTS */}
          <View style={styles.block}>
            <Label text="Display name" />
            <Input value={displayName} onChangeText={setDisplayName} />

            <Label text="Username" />
            <Input value={username} onChangeText={setUsername} autoCapitalize="none" />

            <Label text="Bio" />
            <Input
              value={bio}
              onChangeText={setBio}
              multiline
              style={{ height: 90, textAlignVertical: "top" }}
            />

            <Label text="City" />
            <Input value={city} onChangeText={setCity} />

            <Label text="Gender" />
            <Input value={gender} onChangeText={setGender} />

            <Label text="Birthday" />
            <Input value={birthday} onChangeText={setBirthday} placeholder="YYYY-MM-DD" />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

/* ------------------------------------------------------ */
/*                 REUSABLE COMPONENTS                    */
/* ------------------------------------------------------ */

const Label = ({ text }: { text: string }) => (
  <Text style={styles.label}>{text}</Text>
);

const Input = (props: any) => (
  <TextInput
    {...props}
    placeholderTextColor={COLORS.textDim}
    style={[styles.input, props.style]}
  />
);

/* ------------------------------------------------------ */

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },

  header: {
    paddingTop: Platform.OS === "android" ? 40 : 60,
    paddingBottom: 16,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderColor: COLORS.line,
  },

  scroll: {
    padding: 20,
  },

  avatarBox: {
    width: 110,
    height: 110,
    borderRadius: 60,
    backgroundColor: COLORS.surface,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
    overflow: "hidden",
  },
  avatar: {
    width: "100%",
    height: "100%",
  },
  avatarLabel: {
    color: COLORS.textDim,
    textAlign: "center",
    marginBottom: 30,
  },

  block: {
    marginTop: 12,
  },

  label: {
    color: COLORS.textDim,
    marginBottom: 6,
    fontSize: 13,
  },

  input: {
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 16,
    fontSize: 15,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
});
