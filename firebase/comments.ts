// firebase/comments.ts
import {
    addDoc,
    collection,
    onSnapshot,
    orderBy,
    query,
    serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebaseConfig";

export type Comment = {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: any;
};

function commentsCol(postId: string) {
  return collection(db, "posts", postId, "comments");
}

/** Listen to comments of one post (realtime) */
export function listenToComments(
  postId: string,
  onChange: (comments: Comment[]) => void
) {
  const q = query(commentsCol(postId), orderBy("createdAt", "asc"));

  return onSnapshot(q, (snap) => {
    const list: Comment[] = snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: d.id,
        userId: data.userId,
        userName: data.userName,
        text: data.text,
        createdAt: data.createdAt ?? null,
      };
    });

    onChange(list);
  });
}

/** Add a comment to a post */
export async function addCommentToPost(input: {
  postId: string;
  userId: string;
  userName: string;
  text: string;
}) {
  const { postId, userId, userName, text } = input;

  await addDoc(commentsCol(postId), {
    userId,
    userName,
    text,
    createdAt: serverTimestamp(),
  });
}
