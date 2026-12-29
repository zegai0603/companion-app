import React from "react";
import { List, ListRow } from "@/components/ui/list-row";
import { useT } from "@/lib/i18n";
import { CategoryIcon, getCategoryColor } from "@/lib/categories";
import { formatMoney, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface CategoryTotal {
  category: string;
  amount: number;
  share: number;
}

interface CategoryBreakdownProps {
  totals: CategoryTotal[];
  selected: string | null;
  onSelect: (category: string) => void;
}

/** One row per expense category, largest first, with a bar in the category's colour. */
const CategoryBreakdown: React.FC<CategoryBreakdownProps> = ({ totals, selected, onSelect }) => {
  const t = useT();

  return (
    <List>
      {totals.map(({ category, amount, share }) => {
        const isSelected = selected === category;
        return (
          <ListRow
            key={category}
            role="listitem"
            onSelect={() => onSelect(category)}
            aria-pressed={isSelected}
            edge={isSelected ? "primary" : undefined}
            className={cn(isSelected && "bg-primary-soft/60")}
            leading={<CategoryIcon category={category} />}
            title={t(category)}
            meta={
              <span className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${Math.max(share * 100, 1)}%`, backgroundColor: getCategoryColor(category) }}
                />
              </span>
            }
            trailing={
              <span className="flex shrink-0 flex-col items-end">
                <span className="num text-base font-medium">{formatMoney(amount, { cents: false })}</span>
                <span className="num text-xs text-subtle">{formatPercent(share * 100)}</span>
              </span>
            }
            />
        );
      })}
    </List>
  );
};

export default CategoryBreakdown;
