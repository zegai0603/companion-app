import { useCallback, useMemo } from "react";
import { collection, doc, Timestamp, writeBatch } from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { createPreviewId, deleteTaskDocs } from "@/lib/taskActions";
import { queueWrite } from "@/lib/localSaves";
import { TaskItem } from "@/types/types";

export interface TaskPatch {
  id: string;
  updates: Partial<TaskItem>;
}

export type TasksChange = (update: (tasks: TaskItem[]) => TaskItem[]) => void;

const withoutId = (task: TaskItem): Omit<TaskItem, "id"> => {
  const { id: _id, ...rest } = task;
  void _id;
  return rest;
};

/**
 * Low-level task writes. Every write updates the shell's list first (so the
 * screen reacts immediately) and then, outside preview, queues the commit to
 * `users/{uid}/tasks` without waiting for the server (see `queueWrite`).
 */
export const useTaskWrites = (isPreview: boolean, onTasksChange: TasksChange) => {
  const getUid = useCallback(
    () => (isPreview ? null : auth.currentUser?.uid ?? null),
    [isPreview]
  );

  const patchTasks = useCallback(
    (patches: TaskPatch[]): void => {
      if (patches.length === 0) return;
      const updatedAt = Timestamp.now();
      const byId = new Map(patches.map((patch) => [patch.id, patch.updates]));
      onTasksChange((current) =>
        current.map((task) => {
          const updates = task.id ? byId.get(task.id) : undefined;
          return updates ? { ...task, ...updates, updatedAt } : task;
        })
      );
      const uid = getUid();
      if (!uid) return;
      const batch = writeBatch(db);
      patches.forEach((patch) =>
        batch.update(doc(db, "users", uid, "tasks", patch.id), { ...patch.updates, updatedAt })
      );
      queueWrite(batch.commit());
    },
    [getUid, onTasksChange]
  );

  /** A document id for a new task, fixed before the write (plan roots point at themselves). */
  const newId = useCallback(
    (prefix: string) => {
      const uid = getUid();
      return uid ? doc(collection(db, "users", uid, "tasks")).id : createPreviewId(prefix);
    },
    [getUid]
  );

  /** Creates task documents (with their ids when given, e.g. Undo of a delete). Returns the ids. */
  const createTasks = useCallback(
    (drafts: Array<Omit<TaskItem, "id"> & { id?: string }>): string[] => {
      const uid = getUid();
      const withIds = drafts.map((draft) => ({ ...draft, id: draft.id ?? newId(draft.planNodeType ?? "task") }));
      onTasksChange((current) => {
        const ids = new Set(withIds.map((task) => task.id));
        return [...current.filter((task) => !task.id || !ids.has(task.id)), ...withIds];
      });
      if (uid) {
        const batch = writeBatch(db);
        withIds.forEach((task) => batch.set(doc(db, "users", uid, "tasks", task.id), withoutId(task)));
        queueWrite(batch.commit());
      }
      return withIds.map((task) => task.id);
    },
    [getUid, newId, onTasksChange]
  );

  const deleteTasks = useCallback(
    async (ids: string[]): Promise<void> => {
      if (ids.length === 0) return;
      const removed = new Set(ids);
      onTasksChange((current) => current.filter((task) => !task.id || !removed.has(task.id)));
      const uid = getUid();
      if (uid) await deleteTaskDocs(uid, ids);
    },
    [getUid, onTasksChange]
  );

  /** Puts copies on screen (a just-saved task, or tasks whose delete failed). */
  const upsertLocal = useCallback(
    (previous: TaskItem[]) => {
      const byId = new Map(previous.filter((task) => task.id).map((task) => [task.id!, task]));
      onTasksChange((current) => {
        const present = new Set(current.map((task) => task.id));
        const missing = previous.filter((task) => task.id && !present.has(task.id));
        return [...current.map((task) => (task.id && byId.get(task.id)) || task), ...missing];
      });
    },
    [onTasksChange]
  );

  return useMemo(
    () => ({ getUid, newId, patchTasks, createTasks, deleteTasks, upsertLocal }),
    [getUid, newId, patchTasks, createTasks, deleteTasks, upsertLocal]
  );
};

export type TaskWrites = ReturnType<typeof useTaskWrites>;
