import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Pencil,
  Printer,
  QrCode,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { moveBy, type RowAction, type RowActionId } from "@/utils/adminItems";
import { cn } from "@/lib/utils";
import ActionMenu from "./ActionMenu";
import { iconBtn, sheetCls } from "./styles";

const ACTION_ICONS: Record<RowActionId, React.ComponentType<{ className?: string }>> = {
  open: Eye,
  edit: Pencil,
  hide: EyeOff,
  show: Eye,
  copy: Copy,
  up: ArrowUp,
  down: ArrowDown,
  reset: RotateCcw,
  print: Printer,
  copyCode: Copy,
  delete: Trash2,
};

export const actionItems = (actions: RowAction[]) =>
  actions.map((action) => ({
    ...action,
    icon: action.id === "open" && action.label === "Show card" ? QrCode : ACTION_ICONS[action.id],
    rule: action.id === "reset" || (action.id === "delete" && !actions.some((a) => a.id === "reset")),
  }));

export interface ListItem {
  id: string;
  title: string;
  picture: React.ReactNode;
  /** The second line: short facts, split by dots. Empty ones are skipped. */
  facts: (React.ReactNode | false | null | undefined | "")[];
  /** Stops only: a column of its own on a wide screen, first fact on a phone. */
  time?: string;
  /** One value at the end of the row, like a price. */
  value?: React.ReactNode;
  hidden?: boolean;
  /** None: the row just opens, and shows an arrow instead of the "..." menu. */
  actions?: RowAction[];
}

interface ItemListProps {
  items: ListItem[];
  label: string;
  selectedId?: string | null;
  onOpen: (id: string) => void;
  /** Every menu choice except moving, which the list handles itself. */
  onAction?: (id: string, action: RowActionId) => void;
  /** Given the full new order of ids. */
  onReorder?: (ids: string[]) => void;
  /** Swaps every "..." for a grip. */
  reordering?: boolean;
}

const Row = ({
  item,
  position,
  selected,
  reordering,
  onOpen,
  onPick,
}: {
  item: ListItem;
  position: string;
  selected: boolean;
  reordering: boolean;
  onOpen: () => void;
  onPick: (action: RowActionId) => void;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !reordering,
  });
  const facts = item.facts.filter(Boolean);

  return (
    <motion.li
      ref={setNodeRef}
      // Rows slide to their new place when moved from the menu. While dragging,
      // dnd-kit owns the position instead.
      layout={reordering ? false : "position"}
      transition={{ layout: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } }}
      style={reordering ? { transform: CSS.Translate.toString(transform), transition } : undefined}
      className={cn(
        "relative flex items-center bg-card pr-1 transition-colors first:rounded-t-2xl last:rounded-b-2xl",
        selected ? "bg-accent" : "hover:bg-muted/25",
        isDragging && "z-10 rounded-xl shadow-romantic ring-2 ring-primary",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        disabled={reordering}
        aria-expanded={selected || undefined}
        className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 rounded-xl py-2 pl-3 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
      >
        {item.time && <span className="hidden w-[4.75rem] shrink-0 text-right font-mono text-sm text-muted-foreground lg:block">{item.time}</span>}
        <span
          className={cn(
            "grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent text-[22px] leading-none text-primary [&>svg]:h-5 [&>svg]:w-5",
            item.hidden && "opacity-45 grayscale",
          )}
          aria-hidden
        >
          {item.picture}
        </span>
        <span className="min-w-0 flex-1">
          <span data-row-title className={cn("block truncate font-medium", item.hidden ? "text-muted-foreground" : "text-foreground")}>
            {item.title}
          </span>
          <span className="flex items-center overflow-hidden whitespace-nowrap text-sm text-muted-foreground [&>*+*]:before:mx-1.5 [&>*+*]:before:content-['·'] [&>*:last-child]:truncate [&>*]:shrink-0 [&>*:last-child]:shrink">
            {item.time && <span className="lg:hidden">{item.time}</span>}
            {item.hidden && (
              <span className={cn("inline-flex items-center", item.time && "lg:before:!mx-0 lg:before:!content-none")}>
                <EyeOff className="mr-1 h-3.5 w-3.5" aria-hidden />
                Hidden
              </span>
            )}
            {facts.map((fact, i) => (
              <span key={i} className={cn(typeof fact === "string" ? "block" : "inline-flex items-center", i === 0 && item.time && !item.hidden && "lg:before:!mx-0 lg:before:!content-none")}>
                {fact}
              </span>
            ))}
          </span>
        </span>
        {item.value && <span className="shrink-0 pl-1 text-sm">{item.value}</span>}
      </button>
      {reordering ? (
        <button
          type="button"
          className={cn(iconBtn, "cursor-grab touch-none active:cursor-grabbing")}
          {...attributes}
          {...listeners}
          aria-label={`Move ${item.title}. ${position}`}
        >
          <GripVertical aria-hidden />
        </button>
      ) : item.actions ? (
        <ActionMenu title={item.title} items={actionItems(item.actions)} onPick={(id) => onPick(id as RowActionId)} />
      ) : (
        <ChevronRight className="mx-3 h-5 w-5 shrink-0 text-muted-foreground/60" aria-hidden />
      )}
    </motion.li>
  );
};

/** One white sheet, one line per thing. Everything you can do to a thing is behind its row or its menu. */
const ItemList = ({ items, label, selectedId, onOpen, onAction, onReorder, reordering = false }: ItemListProps) => {
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((i) => i.id);

  const pick = (item: ListItem, action: RowActionId) => {
    if (action === "up" || action === "down") {
      const next = moveBy(ids, item.id, action === "up" ? -1 : 1);
      setAnnouncement(`${item.title} is now ${next.indexOf(item.id) + 1} of ${next.length}`);
      onReorder?.(next);
    } else if (action === "open" || action === "edit") {
      onOpen(item.id);
    } else {
      onAction?.(item.id, action);
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onReorder?.(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul aria-label={label} className={cn(sheetCls, reordering && "overflow-visible")}>
          {items.map((item, index) => (
            <Row
              key={item.id}
              item={item}
              position={`${index + 1} of ${items.length}`}
              selected={selectedId === item.id}
              reordering={reordering}
              onOpen={() => onOpen(item.id)}
              onPick={(action) => pick(item, action)}
            />
          ))}
        </ul>
      </SortableContext>
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </DndContext>
  );
};

export default ItemList;
