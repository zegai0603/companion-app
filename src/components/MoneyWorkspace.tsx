import React from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n";
import Budget from "./Budget";
import Goals from "./Goals";
import Ledger from "./Ledger";
import RecurringTransactions from "./RecurringTransactions";
import { SophosInsightsIcon } from "./SophosIcons";
import { BudgetEntry, Goal, RecurringTransaction, Transaction } from "../types/types";

export type MoneyTab = "budget" | "ledger" | "recurring" | "goals";

const MONEY_TABS: MoneyTab[] = ["budget", "ledger", "recurring", "goals"];

export interface MoneyWorkspaceProps {
  /** Remembered by the shell so Today can deep-link into Budget or Ledger. */
  tab: MoneyTab;
  onTabChange: (tab: MoneyTab) => void;
  transactions: Transaction[];
  monthlyBudgets: BudgetEntry[];
  recurringTransactions: RecurringTransaction[];
  setRecurringTransactions: React.Dispatch<React.SetStateAction<RecurringTransaction[]>>;
  viewedDate: Date;
  todayDateKey: string;
  previewGoals?: Goal[];
  isLoading: boolean;
  isPreview: boolean;
  /** Opens the capture sheet in edit mode. */
  onEditTransaction: (transaction: Transaction) => void;
  /** Deletes at once and shows an Undo toast. */
  onDeleteTransaction: (transaction: Transaction) => void;
  onOpenInsights: () => void;
}

/** Money: Budget (default), Ledger, Recurring and Goals for the month chosen in the header, with Insights one tap away. */
const MoneyWorkspace: React.FC<MoneyWorkspaceProps> = ({
  tab,
  onTabChange,
  transactions,
  monthlyBudgets,
  recurringTransactions,
  setRecurringTransactions,
  viewedDate,
  todayDateKey,
  previewGoals,
  isLoading,
  isPreview,
  onEditTransaction,
  onDeleteTransaction,
  onOpenInsights,
}) => {
  const t = useT();
  const active = MONEY_TABS.includes(tab) ? tab : "budget";

  return (
    <Tabs value={active} onValueChange={(value) => onTabChange(value as MoneyTab)} className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
      <TabsList aria-label={t("Money sections")} className="min-w-0 flex-1">
        <TabsTrigger value="budget">{t("Budget")}</TabsTrigger>
        <TabsTrigger value="ledger">{t("Ledger")}</TabsTrigger>
        <TabsTrigger value="recurring">{t("Recurring")}</TabsTrigger>
        <TabsTrigger value="goals">{t("Goals")}</TabsTrigger>
      </TabsList>
      <Button variant="ghost" size="icon" className="shrink-0" aria-label={t("Insights")} title={t("Insights")} onClick={onOpenInsights}>
        <SophosInsightsIcon />
      </Button>
      </div>

      <TabsContent value="budget">
        <Budget
          monthlyTransactions={transactions}
          monthlyBudgets={monthlyBudgets}
          viewedDate={viewedDate}
          previewGoals={previewGoals}
          isPreview={isPreview}
        />
      </TabsContent>
      <TabsContent value="ledger">
        <Ledger
          transactions={transactions}
          isLoading={isLoading}
          todayDateKey={todayDateKey}
          onEditTransaction={onEditTransaction}
          onDeleteTransaction={onDeleteTransaction}
        />
      </TabsContent>
      <TabsContent value="recurring">
        <RecurringTransactions
          recurringTransactions={recurringTransactions}
          onRecurringTransactionsChange={setRecurringTransactions}
          todayDateKey={todayDateKey}
          isPreview={isPreview}
        />
      </TabsContent>
      <TabsContent value="goals">
        <Goals monthlyTransactions={transactions} viewedDate={viewedDate} previewGoals={previewGoals} isPreview={isPreview} />
      </TabsContent>
    </Tabs>
  );
};

export default MoneyWorkspace;
