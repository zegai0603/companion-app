import React from "react";
import { useLanguage } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PERSONAL_MIN_DAYS, SpendingProfile } from "@/lib/spendingProfile";

/** What the Personal daily limit learned, or why it is still using Dynamic. */
const PersonalNote: React.FC<{ profile: SpendingProfile; className?: string }> = ({ profile, className }) => {
  const { t } = useLanguage();
  return (
    <p className={cn("rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground", className)}>
      {profile.ready
        ? t("Personal: about {weekend} on a weekend day and {weekday} on a weekday, learned from your last {count} days.", {
            weekend: formatMoney(profile.weekendAverage, { cents: false }),
            weekday: formatMoney(profile.weekdayAverage, { cents: false }),
            count: profile.trackedDays,
          })
        : profile.trackedDays < PERSONAL_MIN_DAYS
          ? t("Personal needs {required} days of spending history and has {count}. Using Dynamic until then.", {
              required: PERSONAL_MIN_DAYS,
              count: profile.trackedDays,
            })
          : t("Personal needs more days with logged spending. Using Dynamic until then.")}
    </p>
  );
};

export default PersonalNote;
