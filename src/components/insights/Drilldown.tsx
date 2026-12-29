import React, { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { List } from "@/components/ui/list-row";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useT } from "@/lib/i18n";
import { CategoryIcon } from "@/lib/categories";
import TransactionRow from "../TransactionRow";
import { Transaction } from "../../types/types";

export type DrilldownType = "all" | "spending" | "income" | "saving";

const TYPE_MATCH: Record<DrilldownType, Transaction["type"][] | null> = {
  all: null,
  spending: ["Expense"],
  income: ["Income"],
  saving: ["Savings", "Investment"],
};

const PAGE_SIZE = 30;

interface DrilldownProps {
  transactions: Transaction[];
  type: DrilldownType;
  onTypeChange: (type: DrilldownType) => void;
  category: string | null;
  onClearCategory: () => void;
}

/** The rows behind the period, read-only, filtered by text, type and category. */
const Drilldown: React.FC<DrilldownProps> = ({ transactions, type, onTypeChange, category, onClearCategory }) => {
  const t = useT();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const filtered = useMemo(() => {
    const types = TYPE_MATCH[type];
    const needle = search.trim().toLowerCase();
    return transactions.filter((entry) => {
      if (types && !types.includes(entry.type)) return false;
      if (category && entry.category !== category) return false;
      if (!needle) return true;
      return [entry.description, entry.category, t(entry.category), String(entry.amount)]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [category, search, t, transactions, type]);

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [category, search, transactions, type]);

  const hasFilters = type !== "all" || category !== null || search.trim() !== "";
  const visible = filtered.slice(0, limit);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-subtle"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("Search transactions")}
            aria-label={t("Search transactions")}
            enterKeyHint="search"
            className="pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden"
          />
          {search && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSearch("")}
              aria-label={t("Clear search")}
              className="absolute right-0 top-0 text-muted-foreground"
            >
              <X />
            </Button>
          )}
        </div>

        <ToggleGroup
          type="single"
          value={type}
          onValueChange={(value) => value && onTypeChange(value as DrilldownType)}
          aria-label={t("Transaction type")}
          className="sm:w-auto sm:shrink-0"
        >
          <ToggleGroupItem value="all">{t("All")}</ToggleGroupItem>
          <ToggleGroupItem value="spending">{t("Spending")}</ToggleGroupItem>
          <ToggleGroupItem value="income">{t("Income")}</ToggleGroupItem>
          <ToggleGroupItem value="saving">{t("Saving")}</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {category && (
        <div>
          <button
            type="button"
            onClick={onClearCategory}
            aria-label={t("Remove {category} filter", { category: t(category) })}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border bg-surface py-1 pl-1.5 pr-3 text-sm font-medium text-foreground hover:bg-surface-2"
          >
            <CategoryIcon category={category} size="sm" />
            {t(category)}
            <X className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-lg border bg-surface">
          <EmptyState
            title={t("No transactions match")}
            description={hasFilters ? t("Try another search or filter.") : undefined}
            action={
              hasFilters ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    onTypeChange("all");
                    onClearCategory();
                  }}
                >
                  {t("Clear filters")}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <List>
          {visible.map((entry) => (
            <TransactionRow key={entry.id} transaction={entry} showDate />
          ))}
        </List>
      )}

      {filtered.length > visible.length && (
        <Button variant="outline" className="w-full" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
          {t("Show more")}
          <span className="num text-sm font-normal text-subtle">
            {t("{shown} of {total}", { shown: visible.length, total: filtered.length })}
          </span>
        </Button>
      )}
    </div>
  );
};

export default Drilldown;
