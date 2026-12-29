import React, { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { List, ListRow } from "@/components/ui/list-row";
import { PageSection } from "@/components/ui/page";
import { SectionHeader } from "@/components/ui/section-header";
import { eventDotClass, timeLabel } from "@/components/calendar/EventEditor";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { expandEvents, occurrenceKey } from "@/lib/calendar";
import type { CalendarEvent } from "@/lib/calendar";

const TodayEvents: React.FC<{ events: CalendarEvent[]; todayDateKey: string; onOpenCalendar: () => void }> = ({
  events,
  todayDateKey,
  onOpenCalendar,
}) => {
  const t = useT();
  const today = useMemo(() => expandEvents(events, todayDateKey, todayDateKey), [events, todayDateKey]);
  // An empty day adds nothing to Today; the Calendar tab is always one tap away.
  if (!today.length) return null;
  return (
    <PageSection aria-labelledby="today-events-title">
      <SectionHeader
        id="today-events-title"
        title={t("Today’s events")}
        count={today.length}
        action={
          <Button variant="link" size="sm" onClick={onOpenCalendar}>
            {t("Calendar")}
          </Button>
        }
      />
      <List>
        {today.map((occurrence) => (
          <ListRow
            key={occurrenceKey(occurrence)}
            role="listitem"
            onSelect={onOpenCalendar}
            leading={<span aria-hidden="true" className={cn("h-2.5 w-2.5 shrink-0 rounded-full", eventDotClass(occurrence.event.color))} />}
            title={occurrence.event.title}
            meta={occurrence.event.location || undefined}
            trailing={<span className="num shrink-0 text-sm text-muted-foreground">{timeLabel(occurrence, todayDateKey, t)}</span>}
          />
        ))}
      </List>
    </PageSection>
  );
};

export default TodayEvents;
