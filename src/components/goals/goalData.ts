import { useEffect, useState } from "react";
import {
  collection, doc, documentId, getDocs, onSnapshot, query, setDoc, Timestamp, where, writeBatch,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { queueWrite } from "@/lib/localSaves";
import { getMonthId } from "@/lib/format";
import { choosePrimaryGoal, PRIMARY_GOAL_ID } from "@/lib/goalPlanning";
import { Goal, MonthlyTransactionsDoc, Transaction } from "../../types/types";

export type GoalPatch = Partial<Omit<Goal, "id">>;

export interface PrimaryGoalState {
  goal: Goal | null;
  isLoaded: boolean;
  /** Merges into `goals/primary` (local only in preview); queued, so it works offline. */
  saveGoal: (patch: GoalPatch) => Promise<void>;
}

/**
 * The one goal the planner tracks, at `users/{uid}/goals/primary`. Older
 * multi-goal data is folded into that document the first time it loads.
 */
export const usePrimaryGoal = (previewGoals: Goal[] | undefined, isPreview: boolean): PrimaryGoalState => {
  const [goal, setGoal] = useState<Goal | null>(() => choosePrimaryGoal(previewGoals ?? []));
  const [isLoaded, setIsLoaded] = useState(isPreview);
  const uid = isPreview ? undefined : auth.currentUser?.uid;

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      collection(db, "users", uid, "goals"),
      (snapshot) => {
        const goals = snapshot.docs.map((snapshotDoc) => ({ id: snapshotDoc.id, ...snapshotDoc.data() }) as Goal);
        const primary = choosePrimaryGoal(goals);
        setGoal(primary);
        setIsLoaded(true);

        const needsMigration =
          snapshot.docs.length > 1 || (snapshot.docs[0] && snapshot.docs[0].id !== PRIMARY_GOAL_ID);
        const source = primary ? snapshot.docs.find((snapshotDoc) => snapshotDoc.id === primary.id) : undefined;
        if (!needsMigration || !source) return;

        const batch = writeBatch(db);
        const data = { ...source.data() };
        delete data.priority;
        batch.set(doc(db, "users", uid, "goals", PRIMARY_GOAL_ID), { ...data, updatedAt: Timestamp.now() }, { merge: true });
        snapshot.docs.forEach((snapshotDoc) => {
          if (snapshotDoc.id !== PRIMARY_GOAL_ID) batch.delete(snapshotDoc.ref);
        });
        batch.commit().catch((error) => console.error("Goal migration to primary document failed:", error));
      },
      (error) => {
        console.error("Could not load goals:", error);
        setIsLoaded(true);
      }
    );
  }, [uid]);

  const saveGoal = async (patch: GoalPatch) => {
    const updatedAt = Timestamp.now();
    if (!uid) {
      setGoal((current) => ({
        id: current?.id ?? PRIMARY_GOAL_ID,
        name: "",
        targetAmount: 0,
        currentAmount: 0,
        isManuallySet: true,
        ...current,
        ...patch,
        updatedAt,
      }));
      return;
    }
    queueWrite(setDoc(doc(db, "users", uid, "goals", PRIMARY_GOAL_ID), { ...patch, updatedAt }, { merge: true }));
  };

  return { goal, isLoaded, saveGoal };
};

/** The viewed month and the eleven before it, oldest first. */
export const getHistoryMonthIds = (viewedDate: Date): string[] =>
  Array.from({ length: 12 }, (_, index) => {
    const date = new Date(viewedDate.getFullYear(), viewedDate.getMonth() - (11 - index), 1);
    return getMonthId(date);
  });

/** Ledger entries for the twelve months ending with the viewed month. */
export const useGoalHistory = (
  monthlyTransactions: Transaction[],
  viewedDate: Date,
  isPreview: boolean
): Transaction[] => {
  const [history, setHistory] = useState<Transaction[]>([]);
  const uid = isPreview ? undefined : auth.currentUser?.uid;
  const viewedMonthId = getMonthId(viewedDate);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    const [year, month] = viewedMonthId.split("-").map(Number);
    const [firstMonthId] = getHistoryMonthIds(new Date(year, month - 1, 1));
    // One range query: offline it returns the cached months instead of failing on an uncached one.
    getDocs(query(
      collection(db, "users", uid, "transactions"),
      where(documentId(), ">=", firstMonthId),
      where(documentId(), "<", viewedMonthId)
    ))
      .then((snapshot) => {
        if (cancelled) return;
        setHistory(snapshot.docs.flatMap((monthDoc) => (monthDoc.data() as MonthlyTransactionsDoc).entries ?? []));
      })
      .catch((error) => console.error("Could not load goal history:", error));
    return () => {
      cancelled = true;
    };
  }, [uid, viewedMonthId]);

  // The viewed month always comes from the live ledger the shell passes in.
  return isPreview ? monthlyTransactions : [...history, ...monthlyTransactions];
};
