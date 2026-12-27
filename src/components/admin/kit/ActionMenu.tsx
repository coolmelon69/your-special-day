import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { iconBtn } from "./styles";

export interface MenuItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  /** Small text at the end of the line. */
  end?: React.ReactNode;
  current?: boolean;
  disabled?: boolean;
  danger?: boolean;
  /** Draw a rule above this one. */
  rule?: boolean;
}

interface ActionMenuProps {
  /** What the menu is about, shown on top of it. */
  title: string;
  items: MenuItem[];
  onPick: (id: string) => void;
  /** Defaults to the "..." button. */
  trigger?: React.ReactElement;
  label?: string;
  align?: "start" | "end";
}

const lineCls = "flex w-full items-center gap-3.5 rounded-xl px-3 text-left text-base outline-none";

/** One menu, drawn as a bottom drawer on a phone and a dropdown on anything wider. */
const ActionMenu = ({ title, items, onPick, trigger, label, align = "end" }: ActionMenuProps) => {
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const button = trigger ?? (
    <button type="button" className={iconBtn} aria-label={label ?? `More for ${title}`}>
      <MoreHorizontal aria-hidden />
    </button>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={setOpen} shouldScaleBackground={false}>
        <span className="contents" onClick={() => setOpen(true)}>
          {button}
        </span>
        <DrawerContent overlayClassName="z-[65] bg-foreground/40" className="z-[70] max-h-[85dvh] rounded-t-3xl border-border bg-card px-2 pb-[max(1rem,env(safe-area-inset-bottom))] motion-reduce:!transition-none">
          <DrawerTitle className="truncate px-3 pb-1 pt-4 text-sm font-medium tracking-normal text-muted-foreground">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">Pick what to do</DrawerDescription>
          <div role="menu" aria-label={title} className="overflow-y-auto">
            {items.map(({ id, label: text, icon: Icon, end, current, disabled, danger, rule }) => (
              <div key={id} role="none" className={cn(rule && "mt-1.5 border-t border-border pt-1.5")}>
                <button
                  type="button"
                  role="menuitem"
                  disabled={disabled}
                  aria-current={current || undefined}
                  onClick={() => {
                    setOpen(false);
                    onPick(id);
                  }}
                  className={cn(
                    lineCls,
                    "min-h-12 focus-visible:bg-muted/70 active:bg-muted/70 disabled:opacity-40",
                    danger ? "text-destructive" : "text-foreground",
                    current && "font-semibold",
                  )}
                >
                  {Icon && <Icon className={cn("h-5 w-5 shrink-0", !danger && "text-muted-foreground")} aria-hidden />}
                  <span className="min-w-0 flex-1 truncate">{text}</span>
                  {end && <span className="shrink-0 text-sm font-normal text-muted-foreground">{end}</span>}
                </button>
              </div>
            ))}
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="z-[70] w-72 rounded-2xl bg-card p-1.5 motion-reduce:!animate-none">
        <DropdownMenuLabel className="truncate px-3 text-sm font-medium text-muted-foreground">{title}</DropdownMenuLabel>
        {items.map(({ id, label: text, icon: Icon, end, current, disabled, danger, rule }) => (
          <div key={id} role="none">
            {rule && <DropdownMenuSeparator />}
            <DropdownMenuItem
              disabled={disabled}
              aria-current={current || undefined}
              onSelect={() => onPick(id)}
              className={cn(
                lineCls,
                "min-h-11 cursor-pointer focus:bg-muted/70",
                danger ? "text-destructive focus:text-destructive" : "focus:text-foreground",
                current && "font-semibold",
              )}
            >
              {Icon && <Icon className={cn("h-[18px] w-[18px] shrink-0", !danger && "text-muted-foreground")} aria-hidden />}
              <span className="min-w-0 flex-1 truncate">{text}</span>
              {end && <span className="shrink-0 text-sm font-normal text-muted-foreground">{end}</span>}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ActionMenu;
