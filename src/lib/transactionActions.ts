import { arrayRemove, arrayUnion, doc, DocumentSnapshot, getDocFromCache, Timestamp, writeBatch } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { Transaction } from "../types/types";
import { getMonthId, toDate } from "./format";
import { cancelLocalSave, saveLocally, whenCached } from "./localSaves";
import { formatDateKey } from "./tasks";

/**
 * Transactions live in one document per month (`users/{uid}/transactions/{YYYY-MM}`)
 * as an `entries` array. These helpers are the only place that writes them.
 */

const monthRef = (uid: string, transaction: Transaction) =>
  doc(db, "users", uid, "transactions", getMonthId(toDate(transaction.date)));

export const transactionDay = (transaction: Transaction): string =>
  formatDateKey(toDate(transaction.date));

/** Builds a ledger entry; the id's trailing timestamp orders same-day entries. */
export const newTransaction = (
  fields: Pick<Transaction, "amount" | "description" | "category" | "type">,
  dateKey: string
): Transaction => ({
  ...fields,
  id: `${crypto.randomUUID()}-${Date.now()}`,
  date: Timestamp.fromDate(new Date(`${dateKey}T00:00:00`)),
});

/** Kept on this device until Firestore confirms it, so offline entries are not lost. */
export const addTransaction = (uid: string, transaction: Transaction): Promise<void> =>
  saveLocally(monthRef(uid, transaction), transaction, true);

/** The copy stored on this device, which arrayRemove needs exactly; the caller's copy may differ in some field. */
const storedCopy = async (uid: string, transaction: Transaction): Promise<Transaction> => {
  const cached = await getDocFromCache(monthRef(uid, transaction)).catch(() => null);
  return ((cached?.data()?.entries ?? []) as Transaction[]).find((entry) => entry.id === transaction.id) ?? transaction;
};

const hasEntry = (id: Transaction["id"], present: boolean) => (snapshot: DocumentSnapshot) =>
  ((snapshot.data()?.entries ?? []) as Transaction[]).some((entry) => entry.id === id) === present;

/**
 * Removes the entry. Plain array writes rather than a transaction, so it works offline:
 * done once this device's cache shows the change, and Firestore sends it on reconnect.
 */
export const removeTransaction = async (uid: string, transaction: Transaction): Promise<void> => {
  cancelLocalSave(transaction.id);
  const ref = monthRef(uid, transaction);
  const batch = writeBatch(db);
  batch.update(ref, { entries: arrayRemove(await storedCopy(uid, transaction)) });
  await whenCached(ref, hasEntry(transaction.id, false), batch.commit());
};

/** Replaces an entry, moving it to another month document when its date changed. Works offline. */
export const replaceTransaction = async (
  uid: string,
  previous: Transaction,
  next: Transaction
): Promise<void> => {
  // One batch, so the entry is never in both places or neither.
  const batch = writeBatch(db);
  batch.update(monthRef(uid, previous), { entries: arrayRemove(await storedCopy(uid, previous)) });
  batch.set(monthRef(uid, next), { entries: arrayUnion(next) }, { merge: true });
  const committed = batch.commit();
  await whenCached(monthRef(uid, next), (snapshot) =>
    ((snapshot.data()?.entries ?? []) as Transaction[]).some((entry) => entry.id === next.id && entry.amount === next.amount
      && entry.description === next.description && entry.category === next.category && entry.type === next.type
      && entry.date.seconds === next.date.seconds), committed);
  // Only now: a live receipt for the old copy would otherwise put it back.
  cancelLocalSave(previous.id);
};

export const compareTransactionsNewestFirst = (first: Transaction, second: Transaction): number => {
  const dateDifference = second.date.seconds - first.date.seconds;
  if (dateDifference !== 0) return dateDifference;

  const firstSequence = Number(String(first.id).match(/\d{13}$/)?.[0] ?? 0);
  const secondSequence = Number(String(second.id).match(/\d{13}$/)?.[0] ?? 0);
  return secondSequence - firstSequence;
};
