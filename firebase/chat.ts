// firebase/chat.ts
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDocs,
    limit,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
    setDoc,
    updateDoc,
    where,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

export type Conversation = {
  id: string;
  participants: string[]; // [uid1, uid2] sorted
  lastMessage?: string;
  lastSenderId?: string;
  lastMessageIsMedia?: boolean; // NEW for photo/video preview
  updatedAt?: any;
};

export type Message = {
  id: string;
  senderId: string;
  text?: string;
  mediaUrl?: string;       // NEW
  mediaType?: "image" | "video" | null;
  createdAt: any;
};

function conversationsCol() {
  return collection(db, "conversations");
}

function messagesCol(conversationId: string) {
  return collection(db, "conversations", conversationId, "messages");
}

/* ============================================================================
   GET OR CREATE CONVERSATION
============================================================================ */

export async function getOrCreateConversation(
  uid1: string,
  uid2: string
): Promise<string> {
  if (uid1 === uid2) {
    throw new Error("Cannot chat with yourself.");
  }

  // stable key
  const participants = [uid1, uid2].sort();

  const q = query(
    conversationsCol(),
    where("participants", "array-contains", uid1)
  );

  const snap = await getDocs(q);
  for (const docSnap of snap.docs) {
    const data = docSnap.data() as any;
    const p: string[] = Array.isArray(data.participants)
      ? data.participants
      : [];
    if (
      p.length === 2 &&
      p.includes(uid1) &&
      p.includes(uid2)
    ) {
      return docSnap.id;
    }
  }

  const ref = await addDoc(conversationsCol(), {
    participants,
    lastMessage: "",
    lastSenderId: "",
    lastMessageIsMedia: false,
    updatedAt: serverTimestamp(),
  });

  return ref.id;
}

/* ============================================================================
   LISTEN TO USER CONVERSATIONS
============================================================================ */

export function listenToUserConversations(
  uid: string,
  onChange: (conv: Conversation[]) => void
) {
  const q = query(
    conversationsCol(),
    where("participants", "array-contains", uid)
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: Conversation[] = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          participants: data.participants ?? [],
          lastMessage: data.lastMessage ?? "",
          lastSenderId: data.lastSenderId ?? "",
          lastMessageIsMedia: data.lastMessageIsMedia ?? false,
          updatedAt: data.updatedAt,
        };
      });

      // sort (latest first)
      list.sort((a, b) => {
        const ta = a.updatedAt?.seconds ?? 0;
        const tb = b.updatedAt?.seconds ?? 0;
        return tb - ta;
      });

      onChange(list);
    },
    (err) => console.log("listenToUserConversations error:", err)
  );
}

/* ============================================================================
   LISTEN TO MESSAGES
============================================================================ */

export function listenToMessages(
  conversationId: string,
  onChange: (messages: Message[]) => void,
  onError?: (error: Error) => void
) {
  const q = query(messagesCol(conversationId), orderBy("createdAt", "asc"));

  return onSnapshot(
    q,
    (snap) => {
      const list: Message[] = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          senderId: data.senderId,
          text: data.text ?? null,
          mediaUrl: data.mediaUrl ?? null,
          mediaType: data.mediaType ?? null,
          createdAt: data.createdAt,
        };
      });
      onChange(list);
    },
    (err) => {
      console.log("listenToMessages error:", err);
      onError?.(err);
    }
  );
}

export function listenToConversation(
  conversationId: string,
  onChange: (conversation: Conversation | null) => void,
  onError?: (error: Error) => void
) {
  const convRef = doc(db, "conversations", conversationId);

  return onSnapshot(
    convRef,
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }

      const data = snap.data() as any;
      onChange({
        id: snap.id,
        participants: data.participants ?? [],
        lastMessage: data.lastMessage ?? "",
        lastSenderId: data.lastSenderId ?? "",
        lastMessageIsMedia: data.lastMessageIsMedia ?? false,
        updatedAt: data.updatedAt,
      });
    },
    (err) => {
      console.log("listenToConversation error:", err);
      onError?.(err);
    }
  );
}

/* ============================================================================
   SEND MESSAGE (TEXT OR MEDIA)
============================================================================ */

export async function sendMessage(
  conversationId: string,
  senderId: string,
  payload: {
    text?: string;
    mediaUrl?: string;
    mediaType?: "image" | "video" | null;
  }
) {
  const { text, mediaUrl, mediaType } = payload;

  if (!text && !mediaUrl) return;

  await addDoc(messagesCol(conversationId), {
    senderId,
    text: text ?? null,
    mediaUrl: mediaUrl ?? null,
    mediaType: mediaType ?? null,
    createdAt: serverTimestamp(),
  });

  // update conversation preview
  const convRef = doc(db, "conversations", conversationId);
  await setDoc(
    convRef,
    {
      lastMessage: text ?? (mediaType === "image" ? "📷 Photo" : "🎥 Video"),
      lastSenderId: senderId,
      lastMessageIsMedia: !!mediaUrl,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function updateMessage(
  conversationId: string,
  messageId: string,
  text: string
) {
  if (!text.trim()) return;

  const messageRef = doc(db, "conversations", conversationId, "messages", messageId);
  await updateDoc(messageRef, {
    text,
    updatedAt: serverTimestamp(),
  });

  const convRef = doc(db, "conversations", conversationId);
  await updateDoc(convRef, {
    lastMessage: text,
    lastMessageIsMedia: false,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteMessage(
  conversationId: string,
  messageId: string
) {
  const messageRef = doc(db, "conversations", conversationId, "messages", messageId);
  await deleteDoc(messageRef);
}
