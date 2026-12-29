import React from "react";
import { ListRow } from "@/components/ui/list-row";
import { useLanguage } from "@/lib/i18n";
import { CategoryIcon } from "@/lib/categories";
import { formatDate, formatMoney, toDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Transaction } from "../types/types";

interface TransactionRowProps {
  transaction: Transaction;
  /** Tapping the row opens the edit sheet. */
  onSelect?: () => void;
  showDate?: boolean;
  /** A trailing control such as an overflow menu, kept outside the row button. */
  actions?: React.ReactNode;
}

/**
 * One transaction everywhere it is listed. Income is green with a plus,
 * spending carries a minus, savings and investments are unsigned transfers.
 */
const TransactionRow: React.FC<TransactionRowProps> = ({ transaction, onSelect, showDate = false, actions }) => {
  const { t, locale } = useLanguage();
  const isIncome = transaction.type === "Income";
  const isTransfer = transaction.type === "Savings" || transaction.type === "Investment";
  const meta = [
    t(transaction.category),
    transaction.type === "Expense" ? null : t(transaction.type),
    showDate ? formatDate(toDate(transaction.date), "day", locale) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const row = (
    <ListRow
      onSelect={onSelect}
      className={cn("min-w-0 flex-1", actions && "pr-1")}
      leading={<CategoryIcon category={transaction.category} />}
      title={transaction.description || t(transaction.category)}
      meta={meta}
      trailing={
        <span
          className={cn(
            "num shrink-0 text-base font-medium",
            isIncome ? "text-positive" : "text-foreground"
          )}
        >
          {isTransfer
            ? formatMoney(transaction.amount)
            : formatMoney(isIncome ? transaction.amount : -transaction.amount, { sign: "always" })}
        </span>
      }
    />
  );

  // The listitem wraps the row so a tappable row keeps its button role.
  return (
    <div role="listitem" className={cn("flex items-center", actions && "pr-1")}>
      {row}
      {actions}
    </div>
  );
};

export default TransactionRow;
