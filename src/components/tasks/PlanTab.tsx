import React, { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageStack } from "@/components/ui/page";
import { useT } from "@/lib/i18n";
import { PlanCard } from "./PlanCard";
import { PlanNodeSheet, PlanSheetState } from "./PlanNodeSheet";
import { useTasksWorkspace } from "./TasksContext";

/**
 * Long-term plans: a plan holds branches, steps and dated milestones up to
 * three levels deep. Leaf steps can move into Today. The first plan opens
 * expanded; "New plan" sits after the list.
 */
export const PlanTab: React.FC = () => {
  const t = useT();
  const { lists } = useTasksWorkspace();
  const [sheet, setSheet] = useState<PlanSheetState | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const rootIds = lists.planRoots.map((root) => root.id).filter((id): id is string => Boolean(id));
  const rootKey = rootIds.join("|");

  // Keep expansion in sync with the plan list: the first plan opens on arrival,
  // and a plan created here opens too.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = rootKey ? rootKey.split("|") : [];
    const known = seen.current;
    const added = known && known.size > 0 ? ids.filter((id) => !known.has(id)) : [];
    seen.current = new Set(ids);
    setExpanded((current) => {
      const next = new Set([...current, ...added].filter((id) => ids.includes(id)));
      if (next.size === 0 && ids[0]) next.add(ids[0]);
      const same = next.size === current.size && [...next].every((id) => current.has(id));
      return same ? current : next;
    });
  }, [rootKey]);

  const toggle = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const newPlan = () => setSheet({ mode: "create", nodeType: "plan", parent: null });

  return (
    <PageStack>
      {lists.planRoots.length === 0 ? (
        <div className="rounded-lg border bg-surface">
          <EmptyState
            title={t("No plans yet")}
            action={
              <Button variant="outline" size="sm" onClick={newPlan}>
                <Plus />
                {t("New plan")}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3" data-plan-list="">
            {lists.planRoots.map((root, index) => (
              <PlanCard
                key={root.id}
                root={root}
                index={index}
                count={lists.planRoots.length}
                expanded={Boolean(root.id && expanded.has(root.id))}
                onToggle={() => root.id && toggle(root.id)}
                openSheet={setSheet}
              />
            ))}
          </div>
          <Button variant="outline" className="w-full sm:w-auto sm:self-start" onClick={newPlan}>
            <Plus />
            {t("New plan")}
          </Button>
        </>
      )}
      <PlanNodeSheet
        state={sheet}
        onClose={() => {
          if (sheet?.mode === "create" && sheet.parent?.id) {
            const planId = sheet.parent.planId ?? sheet.parent.id;
            setExpanded((current) => new Set(current).add(planId));
          }
          setSheet(null);
        }}
      />
    </PageStack>
  );
};
