import React from "react";
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { List } from "@/components/ui/list-row";
import { TaskOrderField } from "@/lib/tasks";
import { TaskItem } from "@/types/types";
import { TaskRow, TaskRowVariant } from "./TaskRow";
import { useTasksWorkspace } from "./TasksContext";

const SortableRow: React.FC<{
  task: TaskItem & { id: string };
  variant: TaskRowVariant;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}> = ({ task, variant, onMoveUp, onMoveDown }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id });
  return (
    <TaskRow
      ref={setNodeRef}
      task={task}
      variant={variant}
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
      isDragging={isDragging}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      handleProps={{ ...attributes, ...listeners } as React.HTMLAttributes<HTMLButtonElement>}
    />
  );
};

/**
 * Today and All keep a manual order. Only the grip starts a drag (it has
 * `touch-action: none`), so taps and scrolling on the rest of the row stay
 * normal on phones. Move up/down in the overflow menu covers precise moves.
 */
export const SortableTaskList: React.FC<{
  /** Every task in this order field, so a filtered view keeps hidden positions. */
  ordered: TaskItem[];
  visible: TaskItem[];
  field: TaskOrderField;
  variant: TaskRowVariant;
}> = ({ ordered, visible, field, variant }) => {
  const { actions } = useTasksWorkspace();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const rows = visible.filter((task): task is TaskItem & { id: string } => Boolean(task.id));
  const move = (activeId: string, overId: string) => void actions.reorder(ordered, visible, field, activeId, overId);

  const onDragEnd = (event: DragEndEvent) => {
    const overId = event.over?.id ? String(event.over.id) : null;
    const activeId = String(event.active.id);
    if (overId && overId !== activeId) move(activeId, overId);
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={rows.map((task) => task.id)} strategy={verticalListSortingStrategy}>
        <List data-task-list={variant}>
          {rows.map((task, index) => (
            <SortableRow
              key={task.id}
              task={task}
              variant={variant}
              onMoveUp={index > 0 ? () => move(task.id, rows[index - 1].id) : undefined}
              onMoveDown={index < rows.length - 1 ? () => move(task.id, rows[index + 1].id) : undefined}
            />
          ))}
        </List>
      </SortableContext>
    </DndContext>
  );
};
