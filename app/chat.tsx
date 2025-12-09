// app/auth/chat.tsx
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import {
  Conversation,
  getOrCreateConversation,
  listenToUserConversations,
} from "../firebase/chat";
import { auth, db } from "../firebase/firebaseConfig";

const USER_LOOKUP_FIELDS = ["username", "displayName", "name"] as const;

async function resolveFriendUid(candidate: string): Promise<string> {
  const trimmed = candidate.trim();
  if (!trimmed) {
    throw new Error("Enter your friend's UID or username.");
  }

  const directRef = doc(db, "users", trimmed);
  const directSnap = await getDoc(directRef);
  if (directSnap.exists()) {
    return trimmed;
  }

  for (const field of USER_LOOKUP_FIELDS) {
    const q = query(collection(db, "users"), where(field, "==", trimmed));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs[0].id;
    }
  }

  throw new Error("User not found.");
}

export default function ChatScreen() {
  const router = useRouter();
  const [user, setUser] = useState(auth.currentUser);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
    });
    return unsub;
  }, []);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [friendUid, setFriendUid] = useState("");

  useEffect(() => {
    if (!user?.uid) return;

    const unsub = listenToUserConversations(user.uid, (convs) => {
      setConversations(convs);
      setLoadingConversations(false);
    });

    return unsub;
  }, [user?.uid]);

  useEffect(() => {
    // Reset conversation state when account changes to avoid showing stale IDs.
    setConversations([]);
    setLoadingConversations(true);
  }, [user?.uid]);

  async function handleStartConversation() {
    if (!user?.uid) {
      alert("You must be logged in to use the chat.");
      return;
    }
    if (!friendUid.trim()) {
      alert("Enter your friend's UID or username.");
      return;
    }

    try {
      const resolvedUid = await resolveFriendUid(friendUid);
      const convId = await getOrCreateConversation(user.uid, resolvedUid);
      setFriendUid("");
      router.push(`/chat/${convId}`);
    } catch (e: any) {
      alert(e.message ?? "Error while creating the conversation.");
    }
  }

  if (!user?.uid) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.headerTitle}>Chats</Text>
        <Text style={styles.infoText}>
          Log in to start chatting with your friends.
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Chats</Text>
        <Ionicons name="chatbubbles-outline" size={24} color="#111" />
      </View>

      {/* NEW CONVERSATION */}
      <View style={styles.newConvBox}>
        <TextInput
          style={styles.newConvInput}
          placeholder="Friend UID (temporary)"
          placeholderTextColor="#999"
          value={friendUid}
          onChangeText={setFriendUid}
        />
        <Pressable style={styles.newConvButton} onPress={handleStartConversation}>
          <Text style={styles.newConvButtonText}>Open</Text>
        </Pressable>
      </View>

      {/* CONVERSATIONS LIST */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Conversations</Text>
        {loadingConversations ? (
          <ActivityIndicator />
        ) : conversations.length === 0 ? (
          <Text style={styles.infoText}>
            No conversations yet. Start one above.
          </Text>
        ) : (
          <FlatList
            data={conversations}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.convListContent}
            ItemSeparatorComponent={() => <View style={styles.convSeparator} />}
            renderItem={({ item }) => {
              const otherId =
                item.participants.find((p) => p !== user.uid) ?? "friend";

              return (
                <Pressable
                  onPress={() => router.push(`/chat/${item.id}`)}
                  style={styles.convRow}
                >
                  <Ionicons
                    name="person-circle-outline"
                    size={36}
                    color="#111"
                  />
                  <View style={styles.convRowText}>
                    <Text style={styles.convRowName}>{otherId}</Text>
                  </View>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },

  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: "700",
    color: "#111",
  },

  infoText: {
    color: "#777",
    fontSize: 14,
    paddingHorizontal: 16,
    marginTop: 6,
  },

  newConvBox: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  newConvInput: {
    flex: 1,
    backgroundColor: "#f4f4f4",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111",
    marginRight: 8,
  },
  newConvButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFC00",
  },
  newConvButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#111",
  },

  section: {
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: "#999",
    marginBottom: 4,
  },
  convListContent: {
    paddingVertical: 4,
  },
  convRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: "#fdf7d6",
    borderRadius: 12,
  },
  convRowText: {
    marginLeft: 12,
    flex: 1,
  },
  convRowName: {
    fontSize: 16,
    fontWeight: "600",
    color: "#111",
  },
  convSeparator: {
    height: 1,
    backgroundColor: "#f0f0f0",
    marginVertical: 6,
  },
});
