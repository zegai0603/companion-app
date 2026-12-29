import React from "react";
import { CalendarDays, Mic, PencilLine, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { i18nKey, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  SophosInsightsIcon,
  SophosMark,
  SophosMoneyIcon,
  SophosTasksIcon,
  SophosTodayIcon,
} from "./SophosIcons";

export type Destination = "today" | "money" | "tasks" | "calendar" | "insights";

const CalendarIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <CalendarDays strokeWidth={2} aria-hidden="true" {...props} />
);

/** Where the dock and rail lead. Insights opens from Money and Today. */
export const DESTINATIONS: {
  id: Destination;
  label: string;
  Icon: React.FC<React.SVGProps<SVGSVGElement>>;
}[] = [
  { id: "today", label: i18nKey("Today"), Icon: SophosTodayIcon },
  { id: "money", label: i18nKey("Money"), Icon: SophosMoneyIcon },
  { id: "tasks", label: i18nKey("Tasks"), Icon: SophosTasksIcon },
  { id: "calendar", label: i18nKey("Calendar"), Icon: CalendarIcon },
];

/** Reached from other screens, never from the dock. */
export const SECONDARY_DESTINATIONS: { id: Destination; label: string }[] = [
  { id: "insights", label: i18nKey("Insights") },
];

export const isDestination = (value: unknown): value is Destination =>
  [...DESTINATIONS, ...SECONDARY_DESTINATIONS].some((destination) => destination.id === value);

interface NavProps {
  active: Destination;
  onSelect: (destination: Destination) => void;
  /** Opens the manual entry sheet. */
  onManual: () => void;
  /** Opens the voice assistant. */
  onVoice: () => void;
}

/** The one add control: a menu to add by hand or by voice. */
const AddMenu: React.FC<{ onManual: () => void; onVoice: () => void; side: "top" | "bottom"; children: React.ReactNode }> = ({
  onManual,
  onVoice,
  side,
  children,
}) => {
  const t = useT();
  const pending = React.useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={side === "top" ? "center" : "start"} sideOffset={8} onCloseAutoFocus={(event) => {
        // Open the sheet only after the menu lets go of focus, so the sheet keeps it.
        if (!pending.current) return;
        event.preventDefault();
        pending.current();
        pending.current = null;
      }}>
        <DropdownMenuItem onSelect={() => { pending.current = onManual; }}><PencilLine />{t("Add manually")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => { pending.current = onVoice; }}><Mic />{t("Voice assistant")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const DockItem: React.FC<{
  destination: (typeof DESTINATIONS)[number];
  active: boolean;
  onSelect: () => void;
}> = ({ destination, active, onSelect }) => {
  const t = useT();
  const { Icon } = destination;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-full flex-col items-center justify-center gap-0.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        active ? "font-semibold text-primary" : "text-muted-foreground hover:text-foreground"
      )}
    >
      <Icon className="h-6 w-6" />
      {t(destination.label)}
    </button>
  );
};

/** Phone navigation: four destinations with the add button in the middle. */
export const BottomDock: React.FC<NavProps> = ({ active, onSelect, onManual, onVoice }) => {
  const t = useT();
  const [first, second, third, fourth] = DESTINATIONS;
  return (
    <nav
      aria-label={t("Main")}
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-surface/95 pb-safe-b backdrop-blur supports-[backdrop-filter]:bg-surface/85 lg:hidden"
    >
      <div className="mx-auto grid h-[var(--dock-height)] max-w-xl grid-cols-5">
        <DockItem destination={first} active={active === first.id} onSelect={() => onSelect(first.id)} />
        <DockItem destination={second} active={active === second.id} onSelect={() => onSelect(second.id)} />
        <div className="flex items-center justify-center">
          <AddMenu onManual={onManual} onVoice={onVoice} side="top">
            <button
              type="button"
              aria-label={t("New entry")}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-elevated transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <Plus className="h-7 w-7" strokeWidth={2.25} aria-hidden="true" />
            </button>
          </AddMenu>
        </div>
        <DockItem destination={third} active={active === third.id} onSelect={() => onSelect(third.id)} />
        <DockItem destination={fourth} active={active === fourth.id} onSelect={() => onSelect(fourth.id)} />
      </div>
    </nav>
  );
};

/** Desktop navigation: a quiet left rail with the same destinations. */
export const SideRail: React.FC<NavProps & { isPreview: boolean }> = ({
  active,
  onSelect,
  onManual,
  onVoice,
  isPreview,
}) => {
  const t = useT();
  return (
    <nav
      aria-label={t("Main")}
      className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col gap-1 border-r bg-surface px-3 py-4 lg:flex"
    >
      <div className="mb-4 flex h-11 items-center gap-2.5 px-3">
        <SophosMark className="h-6 w-6 text-primary" />
        <span className="text-lg font-semibold">Sophos</span>
        {isPreview && (
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted-foreground">{t("Preview")}</span>
        )}
      </div>
      <AddMenu onManual={onManual} onVoice={onVoice} side="bottom">
        <Button className="mb-3 justify-start">
          <Plus />
          {t("New entry")}
        </Button>
      </AddMenu>
      {[...DESTINATIONS, { id: "insights" as const, label: i18nKey("Insights"), Icon: SophosInsightsIcon }].map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onSelect(id)}
          aria-current={active === id ? "page" : undefined}
          className={cn(
            "flex h-11 items-center gap-3 rounded-md px-3 text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            active === id
              ? "bg-primary-soft font-semibold text-primary"
              : "text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          )}
        >
          <Icon className="h-5 w-5" />
          {t(label)}
        </button>
      ))}
    </nav>
  );
};
