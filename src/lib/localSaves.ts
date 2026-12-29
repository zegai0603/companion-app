import { onAuthStateChanged } from "firebase/auth";
import {
  arrayUnion, doc, DocumentData, DocumentReference, DocumentSnapshot, onSnapshot,
  runTransaction, setDoc, Timestamp,
} from "firebase/firestore";
import { auth, db } from "../firebaseConfig";

interface LocalSave {
  id: string;
  uid: string;
  path: string;
  entry: DocumentData;
  transaction: boolean;
  failed: boolean;
}

const prefix = "sophos-pending-save:";
const listeners = new Set<() => void>();
const watches = new Map<string, () => void>();
const active = new Set<string>();
let saves: LocalSave[] = [];

const keyFor = (save: LocalSave) => `${prefix}${save.uid}:${save.id}`;
const contains = (save: LocalSave, data?: DocumentData) => save.transaction
  ? data?.entries?.some((entry: DocumentData) => entry.id === save.entry.id)
  : Boolean(data);

// Firestore timestamps must retain their type when a browser receipt is restored.
function decode(value: string): LocalSave {
  return JSON.parse(value, (_key, item) => item && typeof item === "object"
    && typeof item.seconds === "number" && typeof item.nanoseconds === "number"
    ? new Timestamp(item.seconds, item.nanoseconds) : item);
}

function refresh() {
  const next: LocalSave[] = [];
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key?.startsWith(`${prefix}${auth.currentUser?.uid}:`)) continue;
      const value = localStorage.getItem(key);
      if (value) {
        const save = decode(value);
        const parts = save.path?.split("/");
        if (save.uid === auth.currentUser?.uid && keyFor(save) === key
          && parts?.length === 4 && parts[0] === "users" && parts[1] === save.uid
          && parts[2] === (save.transaction ? "transactions" : "tasks")
          && (save.transaction ? save.entry.id === save.id : parts[3] === save.id)) next.push(save);
      }
    }
  } catch (error) {
    console.error("Could not read local save receipts:", error);
  }
  saves = next;
  listeners.forEach((listener) => listener());
}

function finish(save: LocalSave) {
  const key = keyFor(save);
  // Keep the receipt if storage cleanup fails; recovery checks the saved id first.
  try { localStorage.removeItem(key); } catch { return; }
  watches.get(key)?.();
  watches.delete(key);
  refresh();
}

function fail(save: LocalSave) {
  const key = keyFor(save);
  if (!localStorage.getItem(key)) return;
  try { localStorage.setItem(key, JSON.stringify({ ...save, failed: true })); }
  catch (error) { console.error("Could not update local save receipt:", error); }
  watches.get(key)?.();
  watches.delete(key);
  refresh();
}

async function recover(save: LocalSave) {
  const key = keyFor(save);
  if (active.has(key) || auth.currentUser?.uid !== save.uid) return;
  // Another tab finished or deleted this entry; recreating it would undo the deletion.
  if (!localStorage.getItem(key)) {
    watches.get(key)?.();
    watches.delete(key);
    return;
  }
  active.add(key);
  try {
    // A server check makes reload/retry safe even after an ambiguous acknowledgement,
    // an edit, or another tab finishing the same request.
    await runTransaction(db, async (transaction) => {
      if (auth.currentUser?.uid !== save.uid) throw new Error("Account changed");
      const ref = doc(db, save.path);
      const snapshot = await transaction.get(ref);
      if (contains(save, snapshot.data())) return;
      if (!localStorage.getItem(key)) return;
      transaction.set(ref, save.transaction
        ? { entries: arrayUnion(save.entry) } : save.entry, { merge: true });
    });
    finish(save);
  } catch (error) {
    console.error("Could not sync local save:", error);
    if (auth.currentUser?.uid === save.uid) fail(save);
  } finally {
    active.delete(key);
  }
}

function watch(
  save: LocalSave, onLocal?: () => void, onError?: (error: Error) => void, recoverMissing = true,
) {
  const key = keyFor(save);
  if (watches.has(key) || save.failed) return;
  const stop = onSnapshot(doc(db, save.path), { includeMetadataChanges: true }, (snapshot) => {
    if (contains(save, snapshot.data())) {
      onLocal?.();
      if (!snapshot.metadata.hasPendingWrites && !snapshot.metadata.fromCache) finish(save);
    } else if (!snapshot.metadata.hasPendingWrites && !snapshot.metadata.fromCache && !active.has(key)) {
      if (recoverMissing || !localStorage.getItem(key)) void recover(save);
    }
  }, (error) => { fail(save); onError?.(error); });
  watches.set(key, stop);
}

export function subscribeLocalSaves(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getLocalSaves = () => saves;

export function startLocalSaves() {
  const restore = (recoverMissing: boolean) => {
    refresh();
    saves.forEach((save) => watch(save, undefined, undefined, recoverMissing));
  };
  // The tab that wrote the receipt is still saving it. Recovering it here as well could
  // recreate an entry that tab deletes meanwhile; the next app load recovers any leftovers.
  const syncTabs = () => restore(false);
  const stopAuth = onAuthStateChanged(auth, () => {
    watches.forEach((stop) => stop());
    watches.clear();
    restore(true);
  });
  window.addEventListener("storage", syncTabs);
  return () => {
    stopAuth();
    window.removeEventListener("storage", syncTabs);
    watches.forEach((stop) => stop());
    watches.clear();
  };
}

export function retryLocalSave(save: LocalSave) {
  void recover(save);
}

/**
 * Resolves once this device's cache shows `ready` (a queued write is stored there by then,
 * so a reload replays it), or rejects when `write` fails. Offline, `write` waits for the server.
 */
export function whenCached(
  ref: DocumentReference, ready: (snapshot: DocumentSnapshot) => boolean, write: Promise<unknown>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = onSnapshot(ref, (snapshot) => {
      if (ready(snapshot)) { stop(); resolve(); }
    }, (error) => { stop(); reject(error); });
    write.catch((error) => { stop(); reject(error); });
  });
}

const syncFailureListeners = new Set<() => void>();

/** Called when a queued change is later refused by the server; the change is then undone on this device. */
export function subscribeSyncFailures(listener: () => void) {
  syncFailureListeners.add(listener);
  return () => { syncFailureListeners.delete(listener); };
}

/**
 * For a write whose result the app does not need: Firestore applies it to this device at once and
 * sends it when there is a connection, but its promise waits for the server, which offline never
 * answers. So nothing awaits it; a later refusal is reported to `subscribeSyncFailures`.
 */
export function queueWrite(write: Promise<unknown>): void {
  write.catch((error) => {
    console.error("Could not sync a change:", error);
    syncFailureListeners.forEach((listener) => listener());
  });
}

export function cancelLocalSave(id: string | number) {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const value = localStorage.getItem(`${prefix}${uid}:${id}`);
  if (value) finish(decode(value));
}

export function saveLocally(
  ref: DocumentReference, entry: DocumentData, transaction = false,
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || ref.path.split("/")[1] !== uid) throw new Error("Sign in to save");
  const save: LocalSave = { id: transaction ? entry.id : ref.id, uid, path: ref.path, entry, transaction, failed: false };
  // This receipt covers the gap before Firestore persists the write, and retains
  // rejected requests. Separate keys avoid cross-tab read/modify/write races.
  localStorage.setItem(keyFor(save), JSON.stringify(save));
  refresh();
  const key = keyFor(save);
  active.add(key);
  return new Promise<void>((resolve, reject) => {
    watch(save, resolve, reject);
    try {
      const data = transaction ? { entries: arrayUnion(entry) } : entry;
      void setDoc(ref, data, { merge: true }).then(() => {
        finish(save);
        resolve();
      }, (error) => {
        fail(save);
        reject(error);
      }).finally(() => active.delete(key));
    } catch (error) {
      active.delete(key);
      fail(save);
      reject(error);
    }
  });
}
