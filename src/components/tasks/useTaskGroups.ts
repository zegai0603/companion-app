import { useCallback, useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { useToast } from "@/components/ui/toast";
import { useT } from "@/lib/i18n";
import { queueWrite } from "@/lib/localSaves";
import { createPreviewId } from "@/lib/taskActions";
import { TaskGroup, TaskGroupColorToken, TaskItem } from "@/types/types";
import { sortGroups } from "./taskUi";
import { TasksChange } from "./useTaskWrites";

/**
 * Task groups live in `users/{uid}/taskGroups`. The workspace owns this
 * subscription; preview mode keeps groups in local state.
 */
export const useTaskGroups = (
  isPreview: boolean,
  previewTaskGroups: TaskGroup[] | undefined,
  tasks: TaskItem[],
  onTasksChange: TasksChange
) => {
  const t = useT();
  const toast = useToast();
  const [groups, setGroups] = useState<TaskGroup[]>(previewTaskGroups ?? []);
  const uid = isPreview ? null : auth.currentUser?.uid ?? null;

  useEffect(() => {
    if (isPreview) {
      setGroups(previewTaskGroups ?? []);
      return;
    }
    if (!uid) {
      setGroups([]);
      return;
    }
    return onSnapshot(
      collection(db, "users", uid, "taskGroups"),
      (snapshot) =>
        setGroups(snapshot.docs.map((snapshotDoc) => ({ ...snapshotDoc.data(), id: snapshotDoc.id })) as TaskGroup[]),
      (error: Error) => console.error("Could not load task groups:", error)
    );
  }, [isPreview, previewTaskGroups, uid]);

  const sorted = useMemo(() => sortGroups(groups), [groups]);
  const byId = useMemo(() => new Map(sorted.map((group) => [group.id, group])), [sorted]);

  // Writes apply on this device at once (the snapshot shows them); a later server refusal is
  // reported globally and undone by the snapshot, so nothing here waits for the server.
  const createGroup = useCallback(
    (name: string, colorToken: TaskGroupColorToken): string => {
      const now = Timestamp.now();
      const group: Omit<TaskGroup, "id"> = { name: name.trim(), colorToken, createdAt: now, updatedAt: now };
      if (uid) {
        const ref = doc(collection(db, "users", uid, "taskGroups"));
        queueWrite(setDoc(ref, group));
        return ref.id;
      }
      const id = createPreviewId("group");
      setGroups((current) => [...current, { ...group, id }]);
      return id;
    },
    [uid]
  );

  const updateGroup = useCallback(
    (groupId: string, name: string, colorToken: TaskGroupColorToken) => {
      const updates = { name: name.trim(), colorToken, updatedAt: Timestamp.now() };
      setGroups((current) => current.map((group) => (group.id === groupId ? { ...group, ...updates } : group)));
      if (uid) queueWrite(updateDoc(doc(db, "users", uid, "taskGroups", groupId), updates));
    },
    [uid]
  );

  const restoreGroup = useCallback(
    (group: TaskGroup) => {
      if (!group.id) return;
      const { id, ...data } = group;
      setGroups((current) => [...current.filter((entry) => entry.id !== id), group]);
      if (uid) queueWrite(setDoc(doc(db, "users", uid, "taskGroups", id), data));
    },
    [uid]
  );

  /**
   * Deletes the group and moves its tasks to no group, in one batch. An empty
   * group can be brought back with Undo; one with tasks is confirmed first.
   */
  const deleteGroup = useCallback(
    (groupId: string) => {
      const removed = groups.find((group) => group.id === groupId);
      const linked = tasks.filter((task) => task.groupId === groupId && task.id);
      const updatedAt = Timestamp.now();
      setGroups((current) => current.filter((group) => group.id !== groupId));
      onTasksChange((current) =>
        current.map((task) => (task.groupId === groupId ? { ...task, groupId: null, updatedAt } : task))
      );
      if (uid) {
        const batch = writeBatch(db);
        linked.forEach((task) => batch.update(doc(db, "users", uid, "tasks", task.id!), { groupId: null, updatedAt }));
        batch.delete(doc(db, "users", uid, "taskGroups", groupId));
        queueWrite(batch.commit());
      }
      toast({
        message: t("Deleted {name}", { name: removed?.name ?? "" }),
        action:
          removed && linked.length === 0
            ? { label: t("Undo"), onAction: () => restoreGroup(removed) }
            : undefined,
      });
    },
    [groups, onTasksChange, restoreGroup, t, tasks, toast, uid]
  );

  return useMemo(
    () => ({ groups: sorted, groupsById: byId, createGroup, updateGroup, deleteGroup }),
    [byId, createGroup, deleteGroup, sorted, updateGroup]
  );
};

export type TaskGroupsApi = ReturnType<typeof useTaskGroups>;
