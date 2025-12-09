// firebase/likes.ts
import {
    collection,
    deleteDoc,
    doc,
    onSnapshot,
    query,
    serverTimestamp,
    setDoc,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

export type LikesInfo = {
  likedByMe: boolean;
  count: number;
};

function likesCol(postId: string) {
  return collection(db, "posts", postId, "likes");
}

/** Listen to likes (count + if current user liked) */
export function listenToLikes(
  postId: string,
  currentUid: string | null,
  onChange: (info: LikesInfo) => void
) {
  const q = query(likesCol(postId));

  return onSnapshot(q, (snap) => {
    const count = snap.size;
    let likedByMe = false;

    if (currentUid) {
      likedByMe = snap.docs.some((d) => d.id === currentUid);
    }

    onChange({ likedByMe, count });
  });
}

/** Set like/unlike for current user */
export async function setPostLike(
  postId: string,
  userId: string,
  like: boolean
) {
  const likeRef = doc(db, "posts", postId, "likes", userId);

  if (like) {
    await setDoc(likeRef, {
      userId,
      createdAt: serverTimestamp(),
    });
  } else {
    await deleteDoc(likeRef);
  }
}
