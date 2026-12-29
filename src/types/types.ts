// src/types.ts

import { Timestamp } from 'firebase/firestore'; // For client-side Firestore Timestamp

export interface Transaction {
  id: string | number;
  amount: number;
  description: string;
  category: string;
  type: 'Expense' | 'Income' | 'Investment' | 'Savings';
  date: Timestamp;
}

export interface RecurringTransaction {
    id?: string;
    description: string;
    amount: number;
    category: string;
    type: 'Expense' | 'Income' | 'Investment' | 'Savings';
    frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
    dayOfWeek?: number; // 0 (Sun) - 6 (Sat) for weekly
    dayOfMonth?: number; // 1 - 31 for monthly and yearly
    monthOfYear?: number; // 1 - 12 for yearly
    /** Settled through this day; due days after it are still to be posted. */
    lastAdded: Timestamp | null;
}

export interface BudgetEntry {
  id?: string;
  category: string;
  amount: number;
  month?: string;
}

export type TaskStatus = "incomplete" | "completed";

export type TaskRepeatFrequency = "daily" | "weekly" | "monthly" | "yearly";

export type TaskPlanNodeType = "plan" | "branch" | "task" | "milestone";

export type TaskGroupColorToken =
  | "blue"
  | "indigo"
  | "teal"
  | "emerald"
  | "amber"
  | "orange"
  | "rose"
  | "fuchsia"
  | "violet"
  | "slate";

export interface TaskRepeatRule {
  frequency: TaskRepeatFrequency;
}

export interface TaskItem {
  id?: string;
  title: string;
  status: TaskStatus;
  groupId: string | null;
  note: string;
  startDate?: string | null;
  dueDate: string | null;
  repeatRule: TaskRepeatRule | null;
  todayDateKey: string | null;
  backlogOrder: number;
  todayOrder: number | null;
  planNodeType?: TaskPlanNodeType;
  planId?: string | null;
  parentTaskId?: string | null;
  planDepth?: number;
  planOrder?: number;
  completedAt: Timestamp | null;
  nextRecurringDueDate: string | null;
  /** "HH:mm" in Kuala Lumpur time; needs a due date and sends a reminder. */
  dueTime?: string | null;
  /** Kept in step with the due date and time by the task trigger; read by the reminder function. */
  nextReminderAt?: Timestamp | null;
  autoTodayPromotedForDate?: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface TaskGroup {
  id?: string;
  name: string;
  colorToken: TaskGroupColorToken;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserProfileData {
  displayName?: string;
  email: string;
  lifetimeSpending: number;
  lifetimeSavings: number;
  lifetimeNetSavings: number;
  createdAt: Timestamp;
}

export interface MonthlyTransactionsDoc {
  entries: Transaction[];
}

export type NotificationType =
  | "budget-risk"
  | "recurring-due"
  | "goal-pacing"
  | "task-deadline"
  | "system";

export interface NotificationEntry {
  id?: string;
  message: string;
  createdAt: Timestamp;
  isRead: boolean;
  // "daily-limit" only remains so legacy stored budget nudges can be hidden.
  type?: NotificationType | "daily-limit";
  scheduledFor?: string;
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  isManuallySet: boolean;
  targetDate?: string;
  expectedAnnualReturn?: number;
  investmentAllocationPercent?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BudgetTemplateEntry {
  category: string;
  amount: number;
}

export interface BudgetTemplate {
  id: string;
  name: string;
  templateEntries: BudgetTemplateEntry[];
  createdAt: Timestamp;
}
