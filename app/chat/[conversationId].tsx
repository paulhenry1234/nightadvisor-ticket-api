// app/auth/chat/[conversationId].tsx
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Conversation,
  Message,
  deleteMessage,
  listenToConversation,
  listenToMessages,
  sendMessage,
  updateMessage,
} from "../../firebase/chat";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../firebase/firebaseConfig";

export default function ConversationScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ conversationId: string }>();
  const conversationId = params?.conversationId;
  const [user, setUser] = useState(auth.currentUser);
  const { width } = useWindowDimensions();
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
    });
    return unsub;
  }, []);

  const gestureResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (evt, gestureState) =>
          gestureState.numberActiveTouches === 1 &&
          evt.nativeEvent.pageX > width - 40,
        onMoveShouldSetPanResponder: (evt, gestureState) =>
          gestureState.numberActiveTouches === 1 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) &&
          Math.abs(gestureState.dx) > 6,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx > 110 && Math.abs(gesture.dy) < 80) {
            router.replace("/");
          }
        },
      }),
    [router, width]
  );

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messageText, setMessageText] = useState("");
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [isReplyingTo, setIsReplyingTo] = useState<Message | null>(null);

  const messagesListRef = useRef<FlatList<Message> | null>(null);

  useEffect(() => {
    if (!conversationId || !user?.uid) {
      setConversation(null);
      setChatError(null);
      return;
    }

    setChatError(null);
    const unsub = listenToConversation(
      conversationId,
      (conv) => {
        setConversation(conv);
      },
      (err) => {
        setChatError(err.message);
        setConversation(null);
      }
    );

    return unsub;
  }, [conversationId, user?.uid]);

  useEffect(() => {
    if (!conversationId || !user?.uid) {
      setMessages([]);
      setLoadingMessages(false);
      setChatError(null);
      return;
    }

    setLoadingMessages(true);
    setChatError(null);
    const unsub = listenToMessages(
      conversationId,
      (msgs) => {
        setMessages(msgs);
        setLoadingMessages(false);
        setChatError(null);
      },
      (err) => {
        setMessages([]);
        setLoadingMessages(false);
        setChatError(err.message);
      }
    );

    return unsub;
  }, [conversationId, user?.uid]);

  useEffect(() => {
    if (messagesListRef.current && messages.length > 0) {
      messagesListRef.current.scrollToEnd({ animated: true });
    }
  }, [messages]);

  async function handleSendMessage() {
    if (!user?.uid || !conversationId) return;
    const trimmed = messageText.trim();
    if (!trimmed) return;

    try {
      if (editingMessageId && selectedMessage) {
        await updateMessage(conversationId, editingMessageId, trimmed);
        setEditingMessageId(null);
        setSelectedMessage(null);
      } else {
        await sendMessage(conversationId, user.uid, {
          text: isReplyingTo
            ? `${isReplyingTo.senderId} ${trimmed}`
            : trimmed,
        });
        setIsReplyingTo(null);
      }
      setMessageText("");
    } catch (e: any) {
      console.log("sendMessage error:", e);
      alert("Unable to send message for now.");
    }
  }

  const handleMenuAction = async (action: "copy" | "delete" | "edit" | "reply") => {
    if (!selectedMessage || !conversationId) return;
    setMenuVisible(false);
    switch (action) {
      case "copy":
        alert("Copying is not available in this build.");
        break;
      case "delete":
        await deleteMessage(conversationId, selectedMessage.id);
        break;
      case "edit":
        setEditingMessageId(selectedMessage.id);
        setMessageText(selectedMessage.text ?? "");
        break;
      case "reply":
        setIsReplyingTo(selectedMessage);
        setMessageText(`@${selectedMessage.senderId} `);
        break;
    }
  };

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

  if (!conversationId) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.headerTitle}>Chats</Text>
        <Text style={styles.infoText}>No conversation selected.</Text>
      </SafeAreaView>
    );
  }

  const otherId =
    conversation?.participants.find((p) => p !== user.uid) ?? "friend";

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 20 : 0}
      >
        <View style={styles.background}>
          <View style={styles.gradientTop} pointerEvents="none" />
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <View
              {...gestureResponder.panHandlers}
              style={styles.gestureLayer}
            />
          </View>
          <View style={styles.headerRow}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Ionicons name="chevron-back" size={26} color="#0F172A" />
            </Pressable>
            <View style={styles.headerInfo}>
              <Text style={styles.headerTitle}>{otherId}</Text>
              <Text style={styles.headerSubtitle}>
                Messages are end-to-end encrypted
              </Text>
            </View>
            <View style={styles.headerStatus}>
              <Text style={styles.headerStatusText}>Active</Text>
            </View>
          </View>

          {chatError ? (
            <View style={styles.chatErrorBox}>
              <Text style={styles.chatErrorText}>{chatError}</Text>
            </View>
          ) : null}

          <View style={styles.messagesContainer}>
            {loadingMessages ? (
              <ActivityIndicator color="#6B21A8" />
            ) : messages.length === 0 ? (
              <Text style={styles.infoText}>No messages yet.</Text>
            ) : (
              <FlatList
                ref={messagesListRef}
                data={messages}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.messagesListContent}
                renderItem={({ item }) => {
                  const isMine = item.senderId === user.uid;

                  return (
                    <View
                      style={[
                        styles.bubbleRow,
                        isMine ? styles.bubbleRowMe : styles.bubbleRowOther,
                      ]}
                    >
                      <Pressable
                        onLongPress={() => {
                          setSelectedMessage(item);
                          setMenuVisible(true);
                        }}
                        style={[
                          styles.bubble,
                          isMine ? styles.bubbleMe : styles.bubbleOther,
                        ]}
                      >
                        <Text style={styles.bubbleText}>{item.text ?? ""}</Text>
                      </Pressable>
                    </View>
                  );
                }}
              />
            )}
          </View>

          <View style={styles.inputWrapper}>
            <View style={styles.inputBox}>
              <TextInput
                style={styles.messageInput}
                placeholder="Send a message..."
                placeholderTextColor="#9CA3AF"
                value={messageText}
                onChangeText={setMessageText}
                multiline
              />
            </View>
            <Pressable style={styles.sendButton} onPress={handleSendMessage}>
              <Ionicons name="send" size={22} color="#0F172A" />
            </Pressable>
          </View>
          <Modal
            visible={menuVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setMenuVisible(false)}
          >
            <Pressable
              style={styles.modalOverlay}
              onPress={() => setMenuVisible(false)}
            >
              <View style={styles.menu}>
                {["copy", "reply", "edit", "delete"].map((action) => (
                  <Pressable
                    key={action}
                    style={styles.menuItem}
                    onPress={() => handleMenuAction(action as any)}
                  >
                    <Text style={styles.menuText}>{action}</Text>
                  </Pressable>
                ))}
                <Pressable
                  style={styles.menuItem}
                  onPress={() => setMenuVisible(false)}
                >
                  <Text style={[styles.menuText, { color: "#EF4444" }]}>
                    cancel
                  </Text>
                </Pressable>
              </View>
            </Pressable>
          </Modal>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fff",
  },
  background: {
    flex: 1,
    paddingTop: Platform.OS === "ios" ? 12 : 8,
    backgroundColor: "#f4f5f7",
  },
  gradientTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 120,
    backgroundColor: "#e3f2fd",
    opacity: 0.35,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: "700",
    color: "#0F172A",
  },
  headerInfo: {
    flex: 1,
    marginLeft: 12,
  },
  headerSubtitle: {
    fontSize: 12,
    color: "#94A3B8",
  },
  headerStatus: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    backgroundColor: "#DCFCE7",
  },
  headerStatusText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#047857",
  },
  infoText: {
    color: "#94A3B8",
    fontSize: 14,
    textAlign: "center",
    marginTop: 16,
  },
  chatErrorBox: {
    marginHorizontal: 20,
    marginBottom: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: "#fee2e2",
  },
  chatErrorText: {
    color: "#b91c1c",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  messagesContainer: {
    flex: 1,
    paddingHorizontal: 18,
    paddingBottom: 0,
  },
  messagesListContent: {
    paddingBottom: 16,
  },
  bubbleRow: {
    flexDirection: "row",
    marginBottom: 10,
    alignItems: "flex-end",
  },
  bubbleRowMe: {
    justifyContent: "flex-end",
  },
  bubbleRowOther: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "52%",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.015,
    shadowRadius: 3,
    elevation: 0.5,
  },
  bubbleMe: {
    alignSelf: "flex-end",
    backgroundColor: "#E1F7EF",
    borderColor: "#2E7D32",
    borderWidth: 1,
    marginRight: 2,
  },
  bubbleOther: {
    alignSelf: "flex-start",
    backgroundColor: "#F5F5F7",
    borderColor: "#CBD0DB",
    borderWidth: 1,
    marginLeft: 2,
  },
  bubbleText: {
    color: "#0F172A",
    fontSize: 14,
  },
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    backgroundColor: "#fff",
    shadowColor: "#111827",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: -8 },
    shadowRadius: 18,
    elevation: 10,
  },
  inputBox: {
    flex: 1,
    backgroundColor: "#F3F4F6",
    borderRadius: 999,
    marginRight: 12,
  },
  messageInput: {
    minHeight: 44,
    paddingHorizontal: 16,
    fontSize: 15,
    color: "#0F172A",
  },
  sendButton: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: "#FACC15",
    alignItems: "center",
    justifyContent: "center",
  },
  gestureLayer: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: 40,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
    justifyContent: "flex-end",
  },
  menu: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingVertical: 8,
  },
  menuItem: {
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  menuText: {
    fontSize: 16,
    color: "#111",
    textTransform: "capitalize",
  },
});
