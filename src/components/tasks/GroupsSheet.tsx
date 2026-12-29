import React, { FormEvent, useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { List, ListRow } from "@/components/ui/list-row";
import { useT } from "@/lib/i18n";
import { TaskGroup, TaskGroupColorToken } from "@/types/types";
import { ColorSwatches, GroupDot } from "./GroupBits";
import { useTasksWorkspace } from "./TasksContext";

/** Name and colour fields shared by "New group" and editing an existing one. */
const GroupForm: React.FC<{
  idPrefix: string;
  initialName?: string;
  initialColor?: TaskGroupColorToken;
  submitLabel: string;
  onSubmit: (name: string, color: TaskGroupColorToken) => void;
  onCancel?: () => void;
}> = ({ idPrefix, initialName = "", initialColor = "blue", submitLabel, onSubmit, onCancel }) => {
  const t = useT();
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState<TaskGroupColorToken>(initialColor);
  const [error, setError] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(t("Add a group name."));
      return;
    }
    // Saves on this device at once; resetting in the same event means a second tap finds an empty name.
    onSubmit(name, color);
    setName(initialName);
    setColor(initialColor);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <Field label={t("Name")} htmlFor={`${idPrefix}-name`} error={error}>
        <Input
          id={`${idPrefix}-name`}
          value={name}
          placeholder={t("Work, Home, School")}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <ColorSwatches value={color} onChange={setColor} label={t("Colour")} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t("Cancel")}
          </Button>
        )}
        <Button type="submit">{submitLabel}</Button>
      </div>
    </form>
  );
};

/** Create, rename, recolour and delete task groups. */
export const GroupsSheet: React.FC<{ open: boolean; onOpenChange: (open: boolean) => void }> = ({ open, onOpenChange }) => {
  const t = useT();
  const { groups, tasks } = useTasksWorkspace();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<(TaskGroup & { id: string; count: number }) | null>(null);
  const countFor = (groupId: string) => tasks.filter((task) => task.groupId === groupId).length;

  const requestDelete = (group: TaskGroup & { id: string }) => {
    const count = countFor(group.id);
    if (count > 0) setConfirming({ ...group, count });
    else groups.deleteGroup(group.id);
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) setEditingId(null);
          onOpenChange(next);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("Groups")}</DialogTitle>
            <DialogDescription>{t("Groups sort tasks by area of life. Each task can have one.")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="pb-4 sm:pb-5">
            {groups.groups.length > 0 && (
              <List>
                {groups.groups.map((group) =>
                  editingId === group.id ? (
                    <div key={group.id} role="listitem" className="p-4">
                      <GroupForm
                        idPrefix={`group-${group.id}`}
                        initialName={group.name}
                        initialColor={group.colorToken}
                        submitLabel={t("Save")}
                        onCancel={() => setEditingId(null)}
                        onSubmit={(name, color) => {
                          groups.updateGroup(group.id, name, color);
                          setEditingId(null);
                        }}
                      />
                    </div>
                  ) : (
                    <div key={group.id} role="listitem" className="flex items-center pr-1">
                      <ListRow
                        className="min-w-0 flex-1"
                        onSelect={() => setEditingId(group.id)}
                        leading={<GroupDot color={group.colorToken} className="h-3 w-3" />}
                        title={group.name}
                        meta={
                          <span className="num">
                            {countFor(group.id) === 1 ? t("1 task") : t("{count} tasks", { count: countFor(group.id) })}
                          </span>
                        }
                      />
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={t("More actions for “{title}”", { title: group.name })}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditingId(group.id)}>
                            <Pencil />
                            {t("Rename or recolour")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-negative focus:text-negative [&>svg]:text-negative"
                            onSelect={() => requestDelete(group)}
                          >
                            <Trash2 />
                            {t("Delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  )
                )}
              </List>
            )}
            <section aria-labelledby="new-group-title" className="flex flex-col gap-3">
              <h3 id="new-group-title" className="text-base font-semibold">
                {t("New group")}
              </h3>
              <GroupForm
                idPrefix="new-group"
                submitLabel={t("Add group")}
                onSubmit={(name, color) => groups.createGroup(name, color)}
              />
            </section>
          </DialogBody>
        </DialogContent>
      </Dialog>

      <AlertDialog open={Boolean(confirming)} onOpenChange={(next) => !next && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Delete “{name}”?", { name: confirming?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirming?.count === 1
                ? t("1 task will move to No group. This cannot be undone.")
                : t("{count} tasks will move to No group. This cannot be undone.", { count: confirming?.count ?? 0 })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction destructive onClick={() => confirming && groups.deleteGroup(confirming.id)}>
              {t("Delete group")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
