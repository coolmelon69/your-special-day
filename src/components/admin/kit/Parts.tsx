import { useState } from "react";
import { ArrowUpDown, Check, ChevronDown, Plus } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { DisplayHeading } from "@/components/editorial";
import { cn } from "@/lib/utils";
import { useAdminTools, useBottomBar, useUnsaved } from "./AdminProvider";
import { groupLabelCls, hintCls, labelCls, plainBtn, primaryBtn, quietBtn } from "./styles";

/** The title on top of a section, with one line under it and one control beside it at most. */
export const SectionHead = ({ title, sub, side }: { title: string; sub?: React.ReactNode; side?: React.ReactNode }) => (
  <div className="flex items-start justify-between gap-3 pt-6">
    <div className="min-w-0">
      <DisplayHeading as="h1" className="break-words text-[2rem] leading-[1.05] md:text-[2.6rem] lg:text-[2.6rem]">
        {title}
      </DisplayHeading>
      {sub && <div className="mt-1.5 text-[15px] text-muted-foreground">{sub}</div>}
    </div>
    {side}
  </div>
);

export const GroupLabel = ({ children, note }: { children: React.ReactNode; note?: string }) => (
  <h2 className={groupLabelCls}>
    {children}
    {note && <span className="text-right text-sm font-normal text-muted-foreground">{note}</span>}
  </h2>
);

/** The line between a section's title and its list: how many, reorder, add. */
export const ListTools = ({
  count,
  addLabel,
  onAdd,
  reordering,
  onReordering,
}: {
  count: string;
  addLabel: string;
  onAdd: () => void;
  reordering?: boolean;
  onReordering?: (on: boolean) => void;
}) => (
  <div className="flex items-center gap-2 py-3.5">
    <p className="mr-auto min-w-0 text-[15px] text-muted-foreground">{count}</p>
    {reordering ? (
      <button type="button" className={primaryBtn} onClick={() => onReordering?.(false)}>
        <Check aria-hidden />
        Done
      </button>
    ) : (
      <>
        {onReordering && (
          <button type="button" className={cn(quietBtn, "min-w-11 px-3")} onClick={() => onReordering(true)} aria-label="Reorder">
            <ArrowUpDown aria-hidden />
            <span className="hidden sm:inline">Reorder</span>
          </button>
        )}
        <button type="button" className={cn(primaryBtn, "shrink-0")} onClick={onAdd}>
          <Plus aria-hidden />
          {addLabel}
        </button>
      </>
    )}
  </div>
);

/** A label with its control, and one line of help under it. */
export const Field = ({ label, htmlFor, hint, children }: { label: React.ReactNode; htmlFor: string; hint?: React.ReactNode; children: React.ReactNode }) => (
  <div>
    <label className={labelCls} htmlFor={htmlFor}>
      {label}
    </label>
    {children}
    {hint && <p className={hintCls}>{hint}</p>}
  </div>
);

/** A part of a form most people skip. Closed, it still says what it holds. */
export const Fold = ({ label, summary, defaultOpen, children }: { label: string; summary: string; defaultOpen?: boolean; children: React.ReactNode }) => (
  <Collapsible defaultOpen={defaultOpen} className="border-y border-border [&+&]:!mt-0 [&+&]:border-t-0">
    <CollapsibleTrigger className="group flex min-h-[54px] w-full items-center gap-3 rounded-md text-left font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
      {label}
      <span className="ml-auto truncate text-sm font-normal text-muted-foreground">{summary}</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none" aria-hidden />
    </CollapsibleTrigger>
    <CollapsibleContent className="space-y-4 pb-5">{children}</CollapsibleContent>
  </Collapsible>
);

/** A line in a settings sheet: what it is, what it does, and its control. */
export const SettingRow = ({ title, note, htmlFor, children }: { title: string; note?: React.ReactNode; htmlFor?: string; children?: React.ReactNode }) => {
  const Text = htmlFor ? "label" : "div";
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3.5">
      <Text className="min-w-0 flex-1" {...(htmlFor ? { htmlFor } : {})}>
        <span className="block font-medium text-foreground">{title}</span>
        {note && <span className="block text-sm text-muted-foreground">{note}</span>}
      </Text>
      {children}
    </div>
  );
};

/** The site's switch with a full-size touch area around it. */
export const BigSwitch = (props: React.ComponentPropsWithoutRef<typeof Switch>) => <Switch {...props} className={cn("tap-44", props.className)} />;

/** A row of choices where one is on: who gets the coins, which team. */
export const ChoiceRow = <T extends string>({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: T;
  options: { id: T; label: React.ReactNode; disabled?: boolean }[];
  onPick: (id: T) => void;
}) => (
  <div role="group" aria-label={label} className="flex gap-2">
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        aria-pressed={option.id === value}
        disabled={option.disabled}
        onClick={() => onPick(option.id)}
        className={cn(
          plainBtn,
          "flex-1 px-2 transition-colors",
          option.id === value && "border-primary bg-accent text-primary ring-1 ring-inset ring-primary",
        )}
      >
        {option.label}
      </button>
    ))}
  </div>
);

/** Two views of one section. Switching asks first when a form holds changes. */
export const SectionTabs = ({ label, tabs }: { label: string; tabs: { id: string; label: string; body: React.ReactNode }[] }) => {
  const { leave } = useAdminTools();
  const [tab, setTab] = useState(tabs[0].id);
  return (
    <Tabs value={tab} onValueChange={(next) => void leave(() => setTab(next))} activationMode="manual" className="mt-4">
      <TabsList aria-label={label} className="flex h-auto w-full max-w-full overflow-x-auto rounded-xl bg-muted/60 p-1 sm:w-fit">
        {tabs.map(({ id, label: text }) => (
          <TabsTrigger key={id} value={id} className="min-h-11 flex-1 rounded-[10px] px-2 text-[14px] data-[state=active]:bg-card sm:px-5 sm:text-[15px]">
            {text}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map(({ id, body }) => (
        <TabsContent key={id} value={id} className="mt-1">
          {body}
        </TabsContent>
      ))}
    </Tabs>
  );
};

/** For pages of plain fields: shows up only when something changed, and stays in reach while scrolling. */
export const SaveBar = ({
  unsaved,
  saving,
  disabled,
  onSave,
  onDiscard,
  saveLabel = "Save",
}: {
  unsaved: boolean;
  saving?: boolean;
  disabled?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  saveLabel?: string;
}) => {
  useUnsaved("page", unsaved);
  useBottomBar(unsaved);
  if (!unsaved) return null;
  return (
    <div className="sticky bottom-3 z-30 mt-4 flex items-center gap-2 rounded-2xl bg-foreground py-2.5 pl-4 pr-2.5 text-background shadow-romantic duration-200 animate-in fade-in-0 slide-in-from-bottom-3 motion-reduce:!animate-none">
      <p className="mr-auto text-[15px]">Not saved yet</p>
      <button type="button" className={cn(quietBtn, "text-background hover:bg-background/15 hover:text-background")} onClick={onDiscard}>
        Discard
      </button>
      <button type="button" className={primaryBtn} disabled={saving || disabled} onClick={onSave}>
        {saving ? "Saving…" : saveLabel}
      </button>
    </div>
  );
};

export const Loading = ({ children = "Loading…" }: { children?: React.ReactNode }) => (
  <p className="py-10 text-center text-[15px] text-muted-foreground" aria-live="polite">
    {children}
  </p>
);

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-2xl border border-dashed border-border px-5 py-10 text-center text-[15px] text-muted-foreground">{children}</p>
);
