// firebase/posts.ts
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  QuerySnapshot,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";

import { db } from "./firebaseConfig";

/* ============================================================================
   TYPES
============================================================================ */

export type Post = {
  id: string;
  userId: string;
  userName: string;
  caption: string;
  clubName: string;
  mediaUrl: string;
  mediaUrls?: string[];
  createdAt: any;

  likesCount: number;
  commentsCount: number;
};

export type CreatePostInput = {
  userId: string;
  userName: string;
  caption: string;
  clubName: string;
  mediaUrl: string;
};

/* ============================================================================
   COL REFS
============================================================================ */

function postsCol() {
  return collection(db, "posts");
}

/* ============================================================================
   CREATE POST
============================================================================ */

export async function createPost(input: CreatePostInput) {
  const payload = {
    userId: input.userId,
    userName: input.userName,
    caption: input.caption ?? "",
    clubName: input.clubName ?? "",
    mediaUrl: input.mediaUrl,
    mediaUrls: [input.mediaUrl],

    createdAt: serverTimestamp(),

    likesCount: 0,
    commentsCount: 0,
  };

  await addDoc(postsCol(), payload);
}

/* ============================================================================
   DELETE POST
============================================================================ */

export async function deletePost(postId: string) {
  await deleteDoc(doc(db, "posts", postId));
}

/* ============================================================================
   LISTEN FEED — VERSION FULL CLEAN COMPATIBLE AVEC TON HOME
============================================================================ */

export function listenToFeed(
  userIds: string[],
  onChange: (posts: Post[]) => void,
  onError?: (e: any) => void
) {
  // Firebase interdit les "in" query > 10
  const safeIds = userIds.slice(0, 10);

  let q;

  if (safeIds.length > 0) {
    q = query(
      postsCol(),
      where("userId", "in", safeIds),
      limit(50)
    );
  } else {
    q = query(postsCol(), limit(50));
  }

  return onSnapshot(
    q,
    (snap: QuerySnapshot<DocumentData>) => {
      const list: Post[] = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          userId: data.userId,
          userName: data.userName,
          caption: data.caption,
          clubName: data.clubName,
          mediaUrl: data.mediaUrl,
          mediaUrls: data.mediaUrls ?? [],
          createdAt: data.createdAt,

          likesCount: data.likesCount ?? 0,
          commentsCount: data.commentsCount ?? 0,
        };
      });

      // tri par date (newest first)
      list.sort((a, b) => {
        const ta = a.createdAt?.seconds ?? 0;
        const tb = b.createdAt?.seconds ?? 0;
        return tb - ta;
      });

      onChange(list);
    },
    (err) => onError?.(err)
  );
}

/* ============================================================================
   GET POST BY ID
============================================================================ */

export async function getPostById(postId: string): Promise<Post | null> {
  const ref = doc(db, "posts", postId);
  const snap = await getDoc(ref);

  if (!snap.exists()) return null;

  const data = snap.data() as any;

  return {
    id: snap.id,
    userId: data.userId,
    userName: data.userName,
    caption: data.caption,
    clubName: data.clubName,
    mediaUrl: data.mediaUrl,
    mediaUrls: data.mediaUrls ?? [],
    createdAt: data.createdAt,

    likesCount: data.likesCount ?? 0,
    commentsCount: data.commentsCount ?? 0,
  };
}

/* ============================================================================
   GET ALL POSTS FOR USER (PROFILE)
============================================================================ */

export async function getUserPosts(userId: string): Promise<Post[]> {
  const q = query(
    postsCol(),
    where("userId", "==", userId),
    orderBy("createdAt", "desc")
  );

  const snap = await getDocs(q);

  return snap.docs.map((d) => {
    const data = d.data() as any;

    return {
      id: d.id,
      userId: data.userId,
      userName: data.userName,
      caption: data.caption,
      clubName: data.clubName,
      mediaUrl: data.mediaUrl,
      mediaUrls: data.mediaUrls ?? [],
      createdAt: data.createdAt,

      likesCount: data.likesCount ?? 0,
      commentsCount: data.commentsCount ?? 0,
    };
  });
}

/* ============================================================================
   COMMENTS
============================================================================ */

export type PostComment = {
  id: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: any;
};

export function listenToPostComments(
  postId: string,
  cb: (comments: PostComment[]) => void
) {
  const ref = collection(db, "posts", postId, "comments");
  const q = query(ref, orderBy("createdAt", "asc"));

  return onSnapshot(q, (snap) => {
    const out = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as any),
    }));
    cb(out);
  });
}

export async function addCommentToPost({
  postId,
  userId,
  userName,
  text,
}: {
  postId: string;
  userId: string;
  userName: string;
  text: string;
}) {
  const ref = collection(db, "posts", postId, "comments");

  await addDoc(ref, {
    userId,
    userName,
    text,
    createdAt: serverTimestamp(),
  });

  // incrément count
  const snap = await getDoc(doc(db, "posts", postId));
  const prev = snap.data()?.commentsCount ?? 0;

  await updateDoc(doc(db, "posts", postId), {
    commentsCount: prev + 1,
  });
}

/* ============================================================================
   LIKES
============================================================================ */

export function listenToPostLikes(
  postId: string,
  userId: string | null,
  cb: (info: { likedByMe: boolean; count: number }) => void
) {
  const ref = collection(db, "posts", postId, "likes");

  return onSnapshot(ref, (snap) => {
    const likes = snap.docs.map((d) => d.data() as any);

    cb({
      likedByMe: !!likes.find((l) => l.userId === userId),
      count: likes.length,
    });
  });
}

export async function setPostLike(
  postId: string,
  userId: string,
  like: boolean
) {
  const ref = collection(db, "posts", postId, "likes");

  if (like) {
    await addDoc(ref, {
      userId,
      createdAt: serverTimestamp(),
    });
  } else {
    const snap = await getDocs(query(ref, where("userId", "==", userId)));
    for (const d of snap.docs) await deleteDoc(d.ref);
  }

  // update counter
  const likesSnap = await getDocs(ref);
  await updateDoc(doc(db, "posts", postId), {
    likesCount: likesSnap.size,
  });
}
