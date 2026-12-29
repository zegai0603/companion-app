import React, { useMemo, useRef, useState } from "react";
import { MoreHorizontal, Pencil, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { List } from "@/components/ui/list-row";
import { PageStack } from "@/components/ui/page";
import { ListSkeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatMoney, toDate } from "@/lib/format";
import { usePreference } from "@/lib/preferences";
import { formatDateKey, parseDateKey } from "@/lib/tasks";
import TransactionRow from "./TransactionRow";
import { Transaction } from "../types/types";

type LedgerFilter = "all" | "spending" | "income" | "saving";

const FILTERS: LedgerFilter[] = ["all", "spending", "income", "saving"];
const PAGE_SIZE = 50;

const matchesFilter = (transaction: Transaction, filter: LedgerFilter): boolean => {
  switch (filter) {
    case "spending":
      return transaction.type === "Expense";
    case "income":
      return transaction.type === "Income";
    case "saving":
      return transaction.type === "Savings" || transaction.type === "Investment";
    default:
      return true;
  }
};

interface LedgerProps {
  /** The viewed month, newest first. */
  transactions: Transaction[];
  isLoading: boolean;
  todayDateKey: string;
  onEditTransaction: (transaction: Transaction) => void;
  onDeleteTransaction: (transaction: Transaction) => void;
}

/** Every entry of the viewed month, grouped by day, with search and a type filter. */
const Ledger: React.FC<LedgerProps> = ({
  transactions,
  isLoading,
  todayDateKey,
  onEditTransaction,
  onDeleteTransaction,
}) => {
  const { t, locale } = useLanguage();
  const [storedFilter, setFilter] = usePreference<LedgerFilter>("ledger-filter", "all");
  const filter = FILTERS.includes(storedFilter) ? storedFilter : "all";
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const pendingEdit = useRef<Transaction | null>(null);

  const yesterdayKey = useMemo(() => {
    const date = parseDateKey(todayDateKey);
    date.setDate(date.getDate() - 1);
    return formatDateKey(date);
  }, [todayDateKey]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return transactions.filter((transaction) => {
      if (!matchesFilter(transaction, filter)) return false;
      if (!needle) return true;
      return [transaction.description, transaction.category, t(transaction.category)].some((value) =>
        value?.toLowerCase().includes(needle)
      );
    });
  }, [filter, query, t, transactions]);

  // Day totals are the day's whole spending, whatever the search, filter or "Show more" hides.
  const days = useMemo(() => {
    const groups: { key: string; spent: number; entries: Transaction[] }[] = [];
    matches.slice(0, limit).forEach((transaction) => {
      const key = formatDateKey(toDate(transaction.date));
      let group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        group = { key, spent: 0, entries: [] };
        groups.push(group);
      }
      group.entries.push(transaction);
    });
    const spentByDay = new Map<string, number>();
    transactions.forEach((transaction) => {
      if (transaction.type !== "Expense") return;
      const key = formatDateKey(toDate(transaction.date));
      spentByDay.set(key, (spentByDay.get(key) ?? 0) + transaction.amount);
    });
    groups.forEach((group) => {
      group.spent = spentByDay.get(group.key) ?? 0;
    });
    return groups;
  }, [limit, matches, transactions]);

  const changeFilter = (value: string) => {
    if (!value) return;
    setFilter(value as LedgerFilter);
    setLimit(PAGE_SIZE);
  };

  const clearFilters = () => {
    setQuery("");
    setFilter("all");
    setLimit(PAGE_SIZE);
  };

  const dayLabel = (key: string) =>
    key === todayDateKey ? t("Today") : key === yesterdayKey ? t("Yesterday") : formatDate(parseDateKey(key), "weekdayDay", locale);

  if (isLoading) return <ListSkeleton rows={6} />;

  if (transactions.length === 0) {
    return (
      <div className="rounded-lg border bg-surface">
        <EmptyState title={t("No entries this month")} description={t("Tap + to add one.")} />
      </div>
    );
  }

  return (
    <PageStack>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-subtle" aria-hidden="true" />
          <Input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(PAGE_SIZE);
            }}
            placeholder={t("Search description or category")}
            aria-label={t("Search entries")}
            className="pl-10"
            enterKeyHint="search"
            autoComplete="off"
          />
        </div>
        <ToggleGroup type="single" value={filter} onValueChange={changeFilter} aria-label={t("Show")} className="sm:w-auto">
          <ToggleGroupItem value="all">{t("All")}</ToggleGroupItem>
          <ToggleGroupItem value="spending">{t("Spending")}</ToggleGroupItem>
          <ToggleGroupItem value="income">{t("Income")}</ToggleGroupItem>
          <ToggleGroupItem value="saving">{t("Saving")}</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-lg border bg-surface">
          <EmptyState
            title={t("No matching entries")}
            description={t("Try another search or filter.")}
            action={
              <Button variant="outline" onClick={clearFilters}>
                {t("Clear filters")}
              </Button>
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {days.map((day) => (
            <section key={day.key} aria-label={dayLabel(day.key)}>
              <div className="sticky top-[100px] z-10 flex h-9 items-center justify-between bg-background px-1 text-sm">
                <h3 className="font-medium text-foreground">{dayLabel(day.key)}</h3>
                {day.spent > 0 && (
                  <span className="num text-muted-foreground">
                    <span className="sr-only">{t("Spent")} </span>
                    {formatMoney(day.spent)}
                  </span>
                )}
              </div>
              <List>
                {day.entries.map((transaction) => (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    onSelect={() => onEditTransaction(transaction)}
                    actions={
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground"
                            aria-label={t("Actions for {name}", { name: transaction.description || t(transaction.category) })}
                          >
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="end"
                          onCloseAutoFocus={(event) => {
                            if (pendingEdit.current !== transaction) return;
                            // Open the edit sheet once the menu has closed so focus lands in it.
                            event.preventDefault();
                            pendingEdit.current = null;
                            onEditTransaction(transaction);
                          }}
                        >
                          <DropdownMenuItem
                            onSelect={() => {
                              pendingEdit.current = transaction;
                            }}
                          >
                            <Pencil />
                            {t("Edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-negative focus:text-negative [&>svg]:text-negative"
                            onSelect={() => onDeleteTransaction(transaction)}
                          >
                            <Trash2 />
                            {t("Delete")}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    }
                  />
                ))}
              </List>
            </section>
          ))}
          {matches.length > limit && (
            <Button variant="outline" className="self-center" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
              {t("Show more")}
              <span className="num text-subtle">{matches.length - limit}</span>
            </Button>
          )}
        </div>
      )}
    </PageStack>
  );
};

export default Ledger;
