import { useEffect, useState, useSyncExternalStore } from "react";
import { CloudAlert, CloudOff, CloudUpload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useT } from "@/lib/i18n";
import { getLocalSaves, retryLocalSave, startLocalSaves, subscribeLocalSaves } from "@/lib/localSaves";
import { cn } from "@/lib/utils";

/** A header icon that appears only while offline or while entries wait on this device. */
export default function SaveStatus() {
  const t = useT();
  const saves = useSyncExternalStore(subscribeLocalSaves, getLocalSaves);
  const [offline, setOffline] = useState(!navigator.onLine);
  useEffect(startLocalSaves, []);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!saves.length && !offline) return null;

  const failed = saves.filter((save) => save.failed);
  const message = saves.length && failed.length === saves.length
    ? t("Sync needs attention. Your entries are kept on this device.")
    : saves.length
      ? t("Saved on this device. Syncing automatically; no need to submit again.")
      : t("Offline. New transactions and tasks will save on this device.");
  const Icon = failed.length ? CloudAlert : saves.length ? CloudUpload : CloudOff;

  return (
    <>
      <span role="status" className="sr-only">{message}</span>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={message}
            className={cn("shrink-0", failed.length ? "text-caution" : "text-muted-foreground")}
          >
            <Icon />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] p-3 text-sm">
          <p>{message}</p>
          {failed.map((save) => (
            <div key={save.id} className="mt-3 flex items-center gap-2 border-t pt-3">
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium [overflow-wrap:anywhere]">{save.entry.description ?? save.entry.title}</p>
                <p className="text-muted-foreground">{t("Could not sync. Your entry is kept on this device.")}</p>
              </div>
              <Button variant="outline" className="shrink-0" onClick={() => retryLocalSave(save)}>
                {t("Retry sync")}
              </Button>
            </div>
          ))}
        </PopoverContent>
      </Popover>
    </>
  );
}
