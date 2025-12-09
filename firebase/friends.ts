// firebase/friends.ts
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    onSnapshot,
    query,
    serverTimestamp,
    setDoc,
    where,
} from "firebase/firestore";
import { auth, db } from "./firebaseConfig";

/* ============================================================================
   TYPES
   ========================================================================== */

export type FriendshipFirestore = {
  users: string[]; // [uidA, uidB]
  status: "pending" | "accepted" | "blocked";
  requestedBy: string; // uid qui a envoyé la demande
  createdAt: any;
  updatedAt: any;
};

export type FriendshipStatus =
  | "none"
  | "pending_incoming"
  | "pending_outgoing"
  | "friends"
  | "blocked";

/* ============================================================================
   HELPERS
   ========================================================================== */

function requireAuth() {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("User not authenticated");
  }
  return user;
}

// ID unique pour une paire d'utilisateurs, ordre stable
function friendshipId(uid1: string, uid2: string) {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

function friendshipRef(uid1: string, uid2: string) {
  return doc(db, "friendships", friendshipId(uid1, uid2));
}

/* ============================================================================
   ACTIONS PRINCIPALES (comme Snapchat)
   ========================================================================== */

// Tu envoies une demande d'ami
export async function sendFriendRequest(targetUid: string) {
  const me = requireAuth();
  if (me.uid === targetUid) return;

  const ref = friendshipRef(me.uid, targetUid);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    const data = snap.data() as FriendshipFirestore;

    // Déjà amis → rien à faire
    if (data.status === "accepted") return;

    // Il/elle t'avait déjà ajouté → cette action devient une "acceptation"
    if (data.status === "pending" && data.requestedBy === targetUid) {
      await setDoc(
        ref,
        {
          ...data,
          status: "accepted",
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return;
    }

    // Tu as déjà envoyé une demande → ne rien faire
    if (data.status === "pending" && data.requestedBy === me.uid) {
      return;
    }
  }

  // Nouveau doc "pending"
  const payload: FriendshipFirestore = {
    users: [me.uid, targetUid],
    status: "pending",
    requestedBy: me.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(ref, payload);
}

// Tu acceptes une demande qu'on t'a envoyée
export async function acceptFriendRequest(fromUid: string) {
  const me = requireAuth();
  const ref = friendshipRef(me.uid, fromUid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const data = snap.data() as FriendshipFirestore;

  if (data.status !== "pending") return;
  if (data.requestedBy === me.uid) return; // tu ne peux pas "accepter" ta propre demande

  await setDoc(
    ref,
    {
      ...data,
      status: "accepted",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// Tu annules une demande que TU as envoyée
export async function cancelFriendRequest(targetUid: string) {
  const me = requireAuth();
  const ref = friendshipRef(me.uid, targetUid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const data = snap.data() as FriendshipFirestore;
  if (data.status === "pending" && data.requestedBy === me.uid) {
    await deleteDoc(ref);
  }
}

// Tu supprimes un ami (comme "remove friend" sur Snap)
export async function unfriend(targetUid: string) {
  const me = requireAuth();
  const ref = friendshipRef(me.uid, targetUid);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const data = snap.data() as FriendshipFirestore;
  if (data.status === "accepted") {
    await deleteDoc(ref);
  }
}

/* ============================================================================
   LISTENERS EN TEMPS RÉEL
   ========================================================================== */

// Liste des IDs de tes vrais amis (mutuels)
export function listenToFriends(
  uid: string,
  callback: (friendIds: string[]) => void
) {
  const q = query(
    collection(db, "friendships"),
    where("users", "array-contains", uid),
    where("status", "==", "accepted")
  );

  return onSnapshot(q, (snapshot) => {
    const friendIds: string[] = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as FriendshipFirestore;
      const otherUid = data.users[0] === uid ? data.users[1] : data.users[0];
      friendIds.push(otherUid);
    });

    callback(friendIds);
  });
}

// Demandes ENTRANTES (les gens qui t'ont ajouté)
export function listenToIncomingRequests(
  uid: string,
  callback: (fromUids: string[]) => void
) {
  const q = query(
    collection(db, "friendships"),
    where("users", "array-contains", uid),
    where("status", "==", "pending")
  );

  return onSnapshot(q, (snapshot) => {
    const incoming: string[] = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as FriendshipFirestore;
      if (data.requestedBy !== uid) {
        const otherUid = data.users[0] === uid ? data.users[1] : data.users[0];
        incoming.push(otherUid);
      }
    });

    callback(incoming);
  });
}

// Demandes SORTANTES (les gens que TU as ajoutés)
export function listenToOutgoingRequests(
  uid: string,
  callback: (toUids: string[]) => void
) {
  const q = query(
    collection(db, "friendships"),
    where("users", "array-contains", uid),
    where("status", "==", "pending")
  );

  return onSnapshot(q, (snapshot) => {
    const outgoing: string[] = [];

    snapshot.forEach((docSnap) => {
      const data = docSnap.data() as FriendshipFirestore;
      if (data.requestedBy === uid) {
        const otherUid = data.users[0] === uid ? data.users[1] : data.users[0];
        outgoing.push(otherUid);
      }
    });

    callback(outgoing);
  });
}

// Status d'amitié entre toi et un user précis (pour le bouton "Add")
export function listenToFriendshipStatus(
  targetUid: string,
  callback: (status: FriendshipStatus) => void
) {
  const me = requireAuth();
  const ref = friendshipRef(me.uid, targetUid);

  return onSnapshot(ref, (snap) => {
    if (!snap.exists()) {
      callback("none");
      return;
    }

    const data = snap.data() as FriendshipFirestore;

    if (data.status === "blocked") {
      callback("blocked");
      return;
    }

    if (data.status === "accepted") {
      callback("friends");
      return;
    }

    if (data.status === "pending") {
      if (data.requestedBy === me.uid) {
        callback("pending_outgoing");
      } else {
        callback("pending_incoming");
      }
      return;
    }

    callback("none");
  });
}
