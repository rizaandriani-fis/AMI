import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Timestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";

const itemsCol = collection(db, "items");

export type Item = {
  id: string;
  title: string;
  note: string;
  // null briefly while the serverTimestamp() write is pending locally.
  createdAt: Timestamp | null;
  driveFileId?: string | null;
  driveLink?: string | null;
};

/** Live read. Calls `cb` with the current list on every change. Returns the unsubscribe fn. */
export function subscribeItems(cb: (items: Item[]) => void) {
  const q = query(itemsCol, orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Item, "id">) })));
  });
}

/** Create a new item. */
export function addItem(data: { title: string; note: string }) {
  return addDoc(itemsCol, {
    ...data,
    createdAt: serverTimestamp(),
    driveFileId: null,
    driveLink: null,
  });
}

/** Patch an existing item. */
export function updateItem(
  id: string,
  data: Partial<Pick<Item, "title" | "note" | "driveFileId" | "driveLink">>,
) {
  return updateDoc(doc(db, "items", id), data);
}

/** Remove an item. */
export function deleteItem(id: string) {
  return deleteDoc(doc(db, "items", id));
}
