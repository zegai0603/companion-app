import React from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MetricStrip } from "@/components/ui/metric-strip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Skeleton } from "@/components/ui/skeleton";
import { AppLanguage, i18nKey, useLanguage } from "@/lib/i18n";
import { formatDate, formatMoney, toDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { isReminderWindow, ReminderWindow, TaskReminders } from "@/lib/taskReminders";
import { Theme, useTheme } from "./ThemeProvider";
import type { DailyLimitMode } from "./TodayView";
import { UserProfileData } from "../types/types";

const safeAmount = (amount: number | undefined): number =>
  typeof amount === "number" && Number.isFinite(amount) ? amount : 0;

export const getInitials = (profile: UserProfileData | null): string => {
  const source = profile?.displayName?.trim() || profile?.email?.split("@")[0] || "";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const characters =
    parts.length > 1
      ? [Array.from(parts[0])[0], Array.from(parts[1])[0]]
      : Array.from(parts[0]).slice(0, 2);
  return characters.join("").toUpperCase();
};

const SettingRow: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label,
  hint,
  children,
}) => (
  <div className="flex flex-col gap-1.5">
    <p className="text-sm font-medium">{label}</p>
    {children}
    {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
  </div>
);

interface ProfileMenuProps {
  userProfile: UserProfileData | null;
  isPreview: boolean;
  limitMode: DailyLimitMode;
  /** Enough spending history for Personal to replace Dynamic. */
  personalReady: boolean;
  onLimitModeChange: (mode: DailyLimitMode) => void;
  taskReminders: TaskReminders;
  onSignOut: () => void;
}

const REMINDER_WINDOW_HINTS: Record<ReminderWindow, string> = {
  0: i18nKey("Each morning at 8:00, a reminder for tasks due today or overdue."),
  1: i18nKey("Each morning at 8:00, a reminder for tasks due today, tomorrow or overdue."),
  3: i18nKey("Each morning at 8:00, a reminder for tasks due in the next 3 days or overdue."),
  7: i18nKey("Each morning at 8:00, a reminder for tasks due in the next week or overdue."),
};

/** Turns due-soon task push reminders on or off for this device and sets how far ahead they look. */
const TaskReminderSetting: React.FC<{ reminders: TaskReminders }> = ({ reminders }) => {
  const { t } = useLanguage();
  const toast = useToast();
  const { status, windowDays, busy } = reminders;

  if (status === "needs-install" || status === "unsupported") {
    return (
      <SettingRow label={t("Task reminders")}>
        <p className="text-sm text-muted-foreground">
          {status === "needs-install"
            ? t("On iPhone and iPad, add Sophos to your Home Screen (Share, then Add to Home Screen), open it from there and turn reminders on.")
            : t("This browser cannot show notifications.")}
        </p>
      </SettingRow>
    );
  }

  const handleToggle = async (value: string) => {
    if (!value || busy) return;
    if (value === "off") {
      await reminders.disable();
      return;
    }
    const enabled = await reminders.enable();
    if (!enabled && Notification.permission !== "denied") {
      toast({ message: t("Could not turn on reminders. Check your connection and try again."), tone: "negative" });
    }
  };

  const hint =
    status === "on"
      ? t(REMINDER_WINDOW_HINTS[windowDays])
      : status === "blocked"
        ? t("Notifications are blocked for Sophos. Allow them in your browser or phone settings, then try again.")
        : t("Get a morning reminder on this device when tasks are due soon.");

  return (
    <SettingRow label={t("Task reminders")} hint={hint}>
      <ToggleGroup
        type="single"
        value={status === "on" ? "on" : "off"}
        onValueChange={(value) => void handleToggle(value)}
        disabled={busy || status === "checking"}
        aria-label={t("Task reminders")}
      >
        <ToggleGroupItem value="off">{t("Off")}</ToggleGroupItem>
        <ToggleGroupItem value="on">{t("On")}</ToggleGroupItem>
      </ToggleGroup>
      {status === "on" && (
        <ToggleGroup
          type="single"
          value={String(windowDays)}
          onValueChange={(value) => {
            const next = Number(value);
            if (value && isReminderWindow(next)) void reminders.setWindowDays(next);
          }}
          disabled={busy}
          aria-label={t("Remind me about tasks due")}
        >
          <ToggleGroupItem value="0" className="px-2">{t("Today")}</ToggleGroupItem>
          <ToggleGroupItem value="1" className="px-2">{t("1 day")}</ToggleGroupItem>
          <ToggleGroupItem value="3" className="px-2">{t("3 days")}</ToggleGroupItem>
          <ToggleGroupItem value="7" className="px-2">{t("1 week")}</ToggleGroupItem>
        </ToggleGroup>
      )}
    </SettingRow>
  );
};

/** Avatar popover: who you are, lifetime totals, and every app setting in one place. */
const ProfileMenu: React.FC<ProfileMenuProps> = ({
  userProfile,
  isPreview,
  limitMode,
  personalReady,
  onLimitModeChange,
  taskReminders,
  onSignOut,
}) => {
  const { t, language, setLanguage, locale } = useLanguage();
  const { theme, setTheme } = useTheme();
  const net = safeAmount(userProfile?.lifetimeNetSavings);

  return (
    <div className="flex flex-col gap-4">
      {userProfile ? (
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-semibold text-primary">
            {getInitials(userProfile)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">
              {userProfile.displayName?.trim() || userProfile.email.split("@")[0]}
            </p>
            <p className="truncate text-sm text-muted-foreground">{userProfile.email}</p>
            {userProfile.createdAt && (
              <p className="text-xs text-subtle">
                {t("Member since {date}", { date: formatDate(toDate(userProfile.createdAt), "month", locale) })}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3" aria-label={t("Loading")}>
          <Skeleton className="h-11 w-11 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      )}

      {userProfile && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">{t("All-time totals")}</p>
          <MetricStrip
            metrics={[
              { label: t("Spent"), value: formatMoney(safeAmount(userProfile.lifetimeSpending), { cents: false }) },
              { label: t("Saved"), value: formatMoney(safeAmount(userProfile.lifetimeSavings), { cents: false }) },
              {
                label: t("Net"),
                value: formatMoney(net, { cents: false }),
                tone: net < 0 ? "negative" : "positive",
              },
            ]}
          />
        </div>
      )}

      <div className="flex flex-col gap-3 border-t pt-4">
        <SettingRow label={t("Theme")}>
          <ToggleGroup
            type="single"
            value={theme}
            onValueChange={(value) => value && setTheme(value as Theme)}
            aria-label={t("Theme")}
          >
            <ToggleGroupItem value="light">{t("Light")}</ToggleGroupItem>
            <ToggleGroupItem value="dark">{t("Dark")}</ToggleGroupItem>
            <ToggleGroupItem value="system">{t("System")}</ToggleGroupItem>
          </ToggleGroup>
        </SettingRow>

        <SettingRow label={t("Language")}>
          <ToggleGroup
            type="single"
            value={language}
            onValueChange={(value) => value && setLanguage(value as AppLanguage)}
            aria-label={t("Language")}
          >
            <ToggleGroupItem value="en" lang="en">EN</ToggleGroupItem>
            <ToggleGroupItem value="zh-CN" lang="zh-CN">中文</ToggleGroupItem>
          </ToggleGroup>
        </SettingRow>

        <SettingRow
          label={t("Daily limit")}
          hint={
            limitMode === "dynamic"
              ? t("Recalculated each morning from what is left this month.")
              : limitMode === "fixed"
                ? t("The monthly budget split evenly across the month.")
                : personalReady
                  ? t("What is left this month, shared out by how you usually spend, such as more on weekends.")
                  : t("Learns from your spending. Uses Dynamic until there are 4 weeks of history.")
          }
        >
          <ToggleGroup
            type="single"
            value={limitMode}
            onValueChange={(value) => value && onLimitModeChange(value as DailyLimitMode)}
            aria-label={t("Daily limit")}
          >
            <ToggleGroupItem value="dynamic">{t("Dynamic")}</ToggleGroupItem>
            <ToggleGroupItem value="fixed">{t("Fixed")}</ToggleGroupItem>
            <ToggleGroupItem value="personal">{t("Personal")}</ToggleGroupItem>
          </ToggleGroup>
        </SettingRow>

        <TaskReminderSetting reminders={taskReminders} />
      </div>

      {!isPreview && (
        <Button variant="outline" className="w-full" onClick={onSignOut}>
          <LogOut />
          {t("Sign out")}
        </Button>
      )}
    </div>
  );
};

export default ProfileMenu;
