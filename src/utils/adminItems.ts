/**
 * What an admin row offers in its "..." menu, and small list helpers.
 * Pure, so `node src/utils/adminItems.check.ts` can test it.
 */
export type RowKind = "stop" | "coupon" | "slide" | "gift" | "item";
export type RowActionId =
  | "open" | "edit" | "hide" | "show" | "copy" | "up" | "down" | "reset" | "print" | "copyCode" | "delete";

export interface RowAction {
  id: RowActionId;
  label: string;
  disabled?: boolean;
  danger?: boolean;
}

export interface RowState {
  index: number;
  count: number;
  /** Made by the couple, so it can be edited and deleted. Built-in ones can't. */
  custom?: boolean;
  hidden?: boolean;
  /** A gift she has already opened: it's in her book, so it stays. */
  claimed?: boolean;
}

const RESET_LABEL: Partial<Record<RowKind, string>> = {
  stop: "Mark as not collected",
  coupon: "Mark as not used",
};

export const rowActions = (kind: RowKind, state: RowState): RowAction[] => {
  if (kind === "gift") {
    return [
      { id: "open", label: "Show card" },
      { id: "print", label: "Print" },
      { id: "copyCode", label: "Copy code" },
      ...(state.claimed ? [] : [{ id: "delete", label: "Delete", danger: true } as RowAction]),
    ];
  }

  if (kind === "item") {
    return [{ id: "edit", label: "Edit" }, state.hidden ? { id: "show", label: "Show again" } : { id: "hide", label: "Hide" }];
  }

  const actions: RowAction[] = [state.custom ? { id: "edit", label: "Edit" } : { id: "open", label: "Open" }];
  if (kind !== "slide") {
    actions.push(state.hidden ? { id: "show", label: "Show again" } : { id: "hide", label: "Hide" });
    actions.push({ id: "copy", label: "Copy" });
  }
  actions.push({ id: "up", label: "Move up", disabled: state.index <= 0 });
  actions.push({ id: "down", label: "Move down", disabled: state.index >= state.count - 1 });
  const reset = RESET_LABEL[kind];
  if (reset) actions.push({ id: "reset", label: reset });
  if (state.custom) actions.push({ id: "delete", label: "Delete", danger: true });
  return actions;
};

/** The list with one entry moved up (-1) or down (1). Never changes the list it was given. */
export const moveBy = (ids: readonly string[], id: string, by: -1 | 1): string[] => {
  const next = [...ids];
  const from = next.indexOf(id);
  const to = from + by;
  if (from === -1 || to < 0 || to >= next.length) return next;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/** Whether a form still holds exactly what it opened with. */
export const sameDraft = (a: object, b: object): boolean => {
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((k) => k in right && left[k] === right[k]);
};
