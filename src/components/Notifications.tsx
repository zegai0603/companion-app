import React from "react";
import { doc, updateDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "../firebaseConfig";
import { queueWrite } from "@/lib/localSaves";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { EmptyState } from "@/components/ui/empty-state";
import { useLanguage } from "@/lib/i18n";
import { formatDate, formatTime, toDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NotificationEntry } from "../types/types";

interface NotificationsProps {
  notifications: NotificationEntry[];
  hasError?: boolean;
  isPreview: boolean;
  onPreviewRead?: (ids: string[]) => void;
}

/** Bell popover: unread first in weight, one tap marks a notice read. */
const Notifications: React.FC<NotificationsProps> = ({ notifications, hasError, isPreview, onPreviewRead }) => {
  const { t, locale } = useLanguage();
  const unread = notifications.filter((notification) => !notification.isRead && notification.id);

  const markRead = (ids: string[]) => {
    if (ids.length === 0) return;
    if (isPreview) {
      onPreviewRead?.(ids);
      return;
    }
    const user = auth.currentUser;
    if (!user) return;
    if (ids.length === 1) {
      queueWrite(updateDoc(doc(db, "users", user.uid, "notifications", ids[0]), { isRead: true }));
      return;
    }
    const batch = writeBatch(db);
    ids.forEach((id) => batch.update(doc(db, "users", user.uid, "notifications", id), { isRead: true }));
    queueWrite(batch.commit());
  };

  return (
    <div className="flex max-h-[min(28rem,70dvh)] flex-col">
      <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4">
        <div>
          <h2 className="text-base font-semibold">{t("Notifications")}</h2>
          <p className="text-sm text-muted-foreground">
            {unread.length > 0 ? t("{count} unread", { count: unread.length }) : t("All caught up")}
          </p>
        </div>
        {unread.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => markRead(unread.map((notification) => notification.id!))}
          >
            {t("Mark all read")}
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {hasError && <Banner tone="negative" className="m-3">{t("Notifications could not be loaded.")}</Banner>}
        {notifications.length === 0 && !hasError ? (
          <EmptyState
            title={t("No notifications yet")}
            description={t("Budget risks, recurring items and goal pace changes show up here.")}
          />
        ) : (
          <ul className="divide-y">
            {notifications.map((notification) => {
              const created = toDate(notification.createdAt);
              return (
                <li key={notification.id}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2",
                      notification.isRead && "text-muted-foreground"
                    )}
                    onClick={() => notification.id && !notification.isRead && markRead([notification.id])}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-2 h-2 w-2 shrink-0 rounded-full",
                        notification.isRead ? "bg-transparent" : "bg-primary"
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-base", !notification.isRead && "font-medium text-foreground")}>
                        {notification.message}
                      </span>
                      <span className="num mt-0.5 block text-sm text-subtle">
                        {formatDate(created, "day", locale)} · {formatTime(created, locale)}
                      </span>
                    </span>
                    {!notification.isRead && <span className="sr-only">{t("Mark as read")}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default Notifications;
