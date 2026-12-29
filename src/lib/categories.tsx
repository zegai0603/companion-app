import React from "react";
import {
  Briefcase,
  Bitcoin,
  Building2,
  Car,
  Clapperboard,
  Ellipsis,
  Gift,
  HeartPulse,
  Landmark,
  LineChart,
  Palmtree,
  PiggyBank,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  Sunset,
  Utensils,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Transaction } from "../types/types";
import { i18nKey } from "./i18n";

export type TransactionType = Transaction["type"];

export const TRANSACTION_TYPES: TransactionType[] = [
  "Expense",
  "Income",
  "Savings",
  "Investment",
];

/** The single list of categories per transaction type, in display order. */
export const CATEGORIES: Record<TransactionType, string[]> = {
  Expense: [
    "Food",
    "Transport",
    "Shopping",
    "Bills",
    "Entertainment",
    "Health",
    "Miscellaneous",
  ],
  Income: ["Salary", "Freelance", "Gifts", "Investment Return", "Others"],
  Investment: ["Stocks", "Bonds", "Crypto", "Real Estate", "Others"],
  Savings: ["Emergency Fund", "Retirement", "Vacation", "Others"],
};

/** Budgets are set only for expense categories. */
export const EXPENSE_CATEGORIES = CATEGORIES.Expense;

type CategoryStyle = { icon: React.ComponentType<{ className?: string }>; tone: number };

// `tone` picks one of the eight category colour tokens (--cat-1 … --cat-8).
const CATEGORY_STYLES: Record<string, CategoryStyle> = {
  Food: { icon: Utensils, tone: 1 },
  Transport: { icon: Car, tone: 2 },
  Shopping: { icon: ShoppingBag, tone: 3 },
  Bills: { icon: Receipt, tone: 4 },
  Entertainment: { icon: Clapperboard, tone: 6 },
  Health: { icon: HeartPulse, tone: 5 },
  Miscellaneous: { icon: Ellipsis, tone: 8 },
  Salary: { icon: Wallet, tone: 5 },
  Freelance: { icon: Briefcase, tone: 2 },
  Gifts: { icon: Gift, tone: 6 },
  "Investment Return": { icon: Landmark, tone: 7 },
  Stocks: { icon: LineChart, tone: 2 },
  Bonds: { icon: Landmark, tone: 8 },
  Crypto: { icon: Bitcoin, tone: 4 },
  "Real Estate": { icon: Building2, tone: 3 },
  "Emergency Fund": { icon: ShieldCheck, tone: 5 },
  Retirement: { icon: Sunset, tone: 4 },
  Vacation: { icon: Palmtree, tone: 2 },
  Others: { icon: Ellipsis, tone: 8 },
};

const FALLBACK_STYLE: CategoryStyle = { icon: PiggyBank, tone: 8 };

export const getCategoryStyle = (category: string): CategoryStyle =>
  CATEGORY_STYLES[category] ?? FALLBACK_STYLE;

/** The CSS colour for a category, for charts and SVG marks. */
export const getCategoryColor = (category: string, alpha = 1): string =>
  `hsl(var(--cat-${getCategoryStyle(category).tone}) / ${alpha})`;

const toneText: Record<number, string> = {
  1: "text-category-1 bg-category-1/15",
  2: "text-category-2 bg-category-2/15",
  3: "text-category-3 bg-category-3/15",
  4: "text-category-4 bg-category-4/15",
  5: "text-category-5 bg-category-5/15",
  6: "text-category-6 bg-category-6/15",
  7: "text-category-7 bg-category-7/15",
  8: "text-category-8 bg-category-8/15",
};

interface CategoryIconProps {
  category: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/** A tinted round badge with the category's icon. */
export const CategoryIcon: React.FC<CategoryIconProps> = ({
  category,
  size = "md",
  className,
}) => {
  const { icon: Icon, tone } = getCategoryStyle(category);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full",
        toneText[tone],
        size === "sm" && "h-6 w-6 [&_svg]:h-3.5 [&_svg]:w-3.5",
        size === "md" && "h-9 w-9 [&_svg]:h-[18px] [&_svg]:w-[18px]",
        size === "lg" && "h-11 w-11 [&_svg]:h-5 [&_svg]:w-5",
        className
      )}
    >
      <Icon />
    </span>
  );
};

i18nKey("Food");
i18nKey("Transport");
i18nKey("Shopping");
i18nKey("Bills");
i18nKey("Entertainment");
i18nKey("Health");
i18nKey("Miscellaneous");
i18nKey("Salary");
i18nKey("Freelance");
i18nKey("Gifts");
i18nKey("Investment Return");
i18nKey("Others");
i18nKey("Stocks");
i18nKey("Bonds");
i18nKey("Crypto");
i18nKey("Real Estate");
i18nKey("Emergency Fund");
i18nKey("Retirement");
i18nKey("Vacation");
i18nKey("Expense");
i18nKey("Income");
i18nKey("Savings");
i18nKey("Investment");

/** Budget rows that set money aside rather than cap spending. */
export const SAVINGS_BUDGET_CATEGORIES = ["Emergency Fund", "Retirement", "Vacation", "Goals"];

export const isSpendingBudget = (budget: { category: string }): boolean =>
  !SAVINGS_BUDGET_CATEGORIES.includes(budget.category);
