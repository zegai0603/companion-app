import { useEffect, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  Timestamp,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { queueWrite } from "../../lib/localSaves";
import { BudgetEntry, BudgetTemplate, BudgetTemplateEntry } from "../../types/types";

/**
 * Budget documents live at `users/{uid}/budgets/{YYYY-MM}_{category}` with
 * `{ category, amount, month }`; one with an empty category marks a month the user
 * emptied, so it does not borrow last month's. Templates live in `budgetTemplates`.
 * In preview (no Firebase user) every write stays in local state. Writes are queued, not
 * awaited, so they apply at once and sync later when offline.
 */

export const getCategoryKey = (category: string): string => category.trim().toLowerCase();

export const getBudgetDocumentId = (month: string, category: string): string =>
  `${month}_${encodeURIComponent(getCategoryKey(category))}`;

/** One entry per category; older templates with duplicates are summed. */
export const mergeBudgetEntriesByCategory = (entries: BudgetTemplateEntry[]): BudgetTemplateEntry[] => {
  const byCategory = new Map<string, BudgetTemplateEntry>();
  entries.forEach((entry) => {
    const key = getCategoryKey(entry.category);
    const existing = byCategory.get(key);
    byCategory.set(key, existing ? { ...existing, amount: existing.amount + entry.amount } : { ...entry });
  });
  return Array.from(byCategory.values());
};

type Undo = () => void;

export interface BudgetStore {
  budgets: BudgetEntry[];
  /** The viewed month has no budget of its own and shows last month's. */
  isCarriedOver: boolean;
  setAmount: (category: string, amount: number) => void;
  remove: (budget: BudgetEntry) => Undo;
  apply: (entries: BudgetTemplateEntry[]) => Undo;
}

export const useBudgetStore = (
  sourceBudgets: BudgetEntry[],
  month: string,
  isPreview: boolean
): BudgetStore => {
  const [local, setLocal] = useState<BudgetEntry[]>(() =>
    sourceBudgets.map((budget) => ({ ...budget, month }))
  );
  const budgets = isPreview ? local : sourceBudgets;
  const isCarriedOver = !isPreview && budgets.length > 0 && budgets.every((budget) => budget.month !== month);
  const uid = auth.currentUser?.uid;
  const ref = (id: string) => doc(db, "users", uid ?? "_", "budgets", id);
  const entryFor = (category: string, amount: number) => ({ category, amount, month });

  const setAmount = (category: string, amount: number) => {
    const key = getCategoryKey(category);
    if (isPreview) {
      setLocal((current) => {
        const exists = current.some((budget) => getCategoryKey(budget.category) === key);
        return exists
          ? current.map((budget) => (getCategoryKey(budget.category) === key ? { ...budget, amount } : budget))
          : [...current, { id: getBudgetDocumentId(month, category), ...entryFor(category, amount) }];
      });
      return;
    }
    if (!uid) return;
    const batch = writeBatch(db);
    if (isCarriedOver) {
      // Changing any carried-over amount copies the whole budget into this month.
      budgets
        .filter((budget) => getCategoryKey(budget.category) !== key)
        .forEach((budget) => batch.set(ref(getBudgetDocumentId(month, budget.category)), entryFor(budget.category, budget.amount)));
    } else {
      budgets
        .filter((budget) => budget.id && getCategoryKey(budget.category) === key && budget.id !== getBudgetDocumentId(month, category))
        .forEach((budget) => batch.delete(ref(budget.id!)));
    }
    batch.set(ref(getBudgetDocumentId(month, category)), entryFor(category, amount));
    queueWrite(batch.commit());
  };

  const remove = (budget: BudgetEntry): Undo => {
    if (isPreview) {
      const snapshot = local;
      setLocal((current) => current.filter((entry) => entry.id !== budget.id));
      return () => setLocal(snapshot);
    }
    if (!uid) return () => undefined;
    const batch = writeBatch(db);
    const rest = budgets.filter((entry) => entry.id !== budget.id);
    if (isCarriedOver) {
      rest.forEach((entry) => batch.set(ref(getBudgetDocumentId(month, entry.category)), entryFor(entry.category, entry.amount)));
    } else {
      batch.delete(ref(budget.id!));
    }
    if (rest.length === 0) batch.set(ref(getBudgetDocumentId(month, "")), entryFor("", 0));
    queueWrite(batch.commit());
    const restoredId = isCarriedOver ? getBudgetDocumentId(month, budget.category) : budget.id!;
    return () => queueWrite(setDoc(ref(restoredId), entryFor(budget.category, budget.amount)));
  };

  const apply = (entries: BudgetTemplateEntry[]): Undo => {
    const merged = mergeBudgetEntriesByCategory(entries);
    if (isPreview) {
      const snapshot = local;
      setLocal(merged.map((entry) => ({ id: getBudgetDocumentId(month, entry.category), ...entryFor(entry.category, entry.amount) })));
      return () => setLocal(snapshot);
    }
    if (!uid) return () => undefined;
    const previous = budgets.filter((budget) => budget.month === month && budget.id);
    const batch = writeBatch(db);
    previous.forEach((budget) => batch.delete(ref(budget.id!)));
    merged.forEach((entry) => batch.set(ref(getBudgetDocumentId(month, entry.category)), entryFor(entry.category, entry.amount)));
    queueWrite(batch.commit());
    return () => {
      const undoBatch = writeBatch(db);
      merged.forEach((entry) => undoBatch.delete(ref(getBudgetDocumentId(month, entry.category))));
      previous.forEach((budget) =>
        undoBatch.set(ref(budget.id!), { category: budget.category, amount: budget.amount, month })
      );
      queueWrite(undoBatch.commit());
    };
  };

  return { budgets, isCarriedOver, setAmount, remove, apply };
};

/** Merges duplicate category documents for the viewed month into the canonical id, once per month. */
export const useDuplicateBudgetRepair = (budgets: BudgetEntry[], month: string, isPreview: boolean): void => {
  const [repaired] = useState(() => new Set<string>());
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid || isPreview || repaired.has(month)) return;

    const byCategory = new Map<string, BudgetEntry[]>();
    budgets.forEach((budget) => {
      if (!budget.id || (budget.month ?? month) !== month) return;
      const key = getCategoryKey(budget.category);
      byCategory.set(key, [...(byCategory.get(key) ?? []), budget]);
    });
    const duplicates = Array.from(byCategory.values()).filter((group) => group.length > 1);
    if (duplicates.length === 0) return;

    repaired.add(month);
    const batch = writeBatch(db);
    duplicates.forEach((group) => {
      const canonicalId = getBudgetDocumentId(month, group[0].category);
      batch.set(doc(db, "users", uid, "budgets", canonicalId), {
        category: group[0].category,
        amount: group.reduce((sum, budget) => sum + budget.amount, 0),
        month,
      });
      group
        .filter((budget) => budget.id !== canonicalId)
        .forEach((budget) => batch.delete(doc(db, "users", uid, "budgets", budget.id!)));
    });
    batch.commit().catch((error) => {
      console.error("Failed to consolidate duplicate budget categories:", error);
      repaired.delete(month);
    });
  }, [budgets, isPreview, month, repaired]);
};

export interface TemplateStore {
  templates: BudgetTemplate[];
  save: (name: string, entries: BudgetTemplateEntry[]) => BudgetTemplate;
  remove: (template: BudgetTemplate) => Undo;
}

export const useTemplateStore = (isPreview: boolean): TemplateStore => {
  const [templates, setTemplates] = useState<BudgetTemplate[]>([]);
  const uid = isPreview ? undefined : auth.currentUser?.uid;

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      collection(db, "users", uid, "budgetTemplates"),
      (snapshot) =>
        setTemplates(
          snapshot.docs
            .map((snapshotDoc) => ({ id: snapshotDoc.id, ...snapshotDoc.data() }) as BudgetTemplate)
            .sort((first, second) => (first.createdAt?.seconds ?? 0) - (second.createdAt?.seconds ?? 0))
        ),
      (error) => console.error("Could not load budget templates:", error)
    );
  }, [uid]);

  const save = (name: string, entries: BudgetTemplateEntry[]): BudgetTemplate => {
    const data = {
      name,
      templateEntries: mergeBudgetEntriesByCategory(entries).map(({ category, amount }) => ({ category, amount })),
      createdAt: Timestamp.now(),
    };
    if (!uid) {
      const template = { id: `preview-template-${Date.now()}`, ...data };
      setTemplates((current) => [...current, template]);
      return template;
    }
    const created = doc(collection(db, "users", uid, "budgetTemplates"));
    queueWrite(setDoc(created, data));
    return { id: created.id, ...data };
  };

  const remove = (template: BudgetTemplate): Undo => {
    const { id, ...data } = template;
    if (!uid) {
      setTemplates((current) => current.filter((entry) => entry.id !== id));
      return () => setTemplates((current) => [...current, template]);
    }
    queueWrite(deleteDoc(doc(db, "users", uid, "budgetTemplates", id)));
    return () => queueWrite(setDoc(doc(db, "users", uid, "budgetTemplates", id), data));
  };

  return { templates, save, remove };
};
