"use client";

import * as React from "react";
import { Autocomplete } from "@base-ui/react/autocomplete";
import fuzzysort from "fuzzysort";
import { SearchIcon } from "lucide-react";
import { cn } from "../../lib/utils.js";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./dialog.js";
import { InputGroup, InputGroupAddon } from "./input-group.js";

type CommandEntry = {
  value: string;
  label: string;
  keywords: readonly string[];
  disabled: boolean;
  id: string;
  order: number;
  /** The `CommandGroup` the item sits in, if any. */
  group: string | null;
  forceMount: boolean;
};
type CommandFilter = (value: string, search: string, keywords?: string[]) => number;
/**
 * What a query leaves showing, best first. A block is a `CommandGroup`, or an item outside any
 * group. Blocks rank by their best item, items by their own score; ties keep source order.
 */
type CommandRanking = {
  /** A query is narrowing and ranking the list. */
  active: boolean;
  /** Ids of the entries that show: the matches and any `forceMount` item. */
  shown: ReadonlySet<string>;
  /** How many entries match, leaving out `forceMount` items that do not. */
  matched: number;
  /** The entries that show, top to bottom. */
  items: readonly CommandEntry[];
  /** Entry id to its place in its block. */
  place: ReadonlyMap<string, number>;
  /** Block key to its place among the blocks that show. */
  blocks: ReadonlyMap<string, number>;
  /** The blocks that show are no longer in source order. */
  reordered: boolean;
};
type CommandContextValue = {
  query: string;
  setQuery: (query: string) => void;
  active: string;
  entries: ReadonlyMap<string, CommandEntry>;
  ranking: CommandRanking;
  register: (key: string, entry: CommandEntry | null) => void;
};
const CommandContext = React.createContext<CommandContextValue | null>(null);
const CommandGroupContext = React.createContext<string | null>(null);
function useCommand() {
  const value = React.useContext(CommandContext);
  if (!value) throw new Error("Command parts must be inside Command");
  return value;
}
const blockOf = (entry: Pick<CommandEntry, "group" | "id">) => entry.group ?? `item:${entry.id}`;
const fuzzyKeys = [
  (entry: CommandEntry) => entry.label,
  (entry: CommandEntry) => entry.value,
  (entry: CommandEntry) => entry.keywords.join(" "),
];
/**
 * Scores each entry for the query. With no `filter`, the letters typed must appear in order in
 * the label, the value or the keywords; words typed apart may match in different ones. A match
 * that sits together, starts a word or comes early scores higher.
 */
function scoreEntries(entries: readonly CommandEntry[], query: string, filter?: CommandFilter) {
  const scores = new Map<string, number>();
  if (filter) {
    for (const entry of entries) {
      const score = filter(entry.value, query, [...entry.keywords]);
      if (score > 0) scores.set(entry.id, score);
    }
    return scores;
  }
  const results = fuzzysort.go(query.trim(), entries, { keys: fuzzyKeys, limit: 0, threshold: 0 });
  for (const result of results) scores.set(result.obj.id, Math.max(result.score, Number.MIN_VALUE));
  return scores;
}
function rankEntries(
  entries: readonly CommandEntry[],
  query: string,
  shouldFilter: boolean,
  filter?: CommandFilter,
): CommandRanking {
  if (!shouldFilter || !query.trim())
    return {
      active: false,
      shown: new Set(entries.map((entry) => entry.id)),
      matched: entries.length,
      items: entries,
      place: new Map(),
      blocks: new Map(),
      reordered: false,
    };
  const scores = scoreEntries(entries, query, filter);
  const blocks = new Map<string, { best: number; first: number; members: CommandEntry[] }>();
  for (const entry of entries) {
    const score = scores.get(entry.id) ?? 0;
    if (score <= 0 && !entry.forceMount) continue;
    const key = blockOf(entry);
    let block = blocks.get(key);
    if (!block) blocks.set(key, (block = { best: 0, first: blocks.size, members: [] }));
    block.best = Math.max(block.best, score);
    block.members.push(entry);
  }
  const sorted = [...blocks].sort(([, a], [, b]) => b.best - a.best || a.first - b.first);
  const items: CommandEntry[] = [];
  const place = new Map<string, number>();
  const ranks = new Map<string, number>();
  sorted.forEach(([key, block], rank) => {
    ranks.set(key, rank);
    // Array sort is stable, so equal scores keep source order.
    block.members
      .sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0))
      .forEach((entry, index) => {
        place.set(entry.id, index);
        items.push(entry);
      });
  });
  return {
    active: true,
    shown: new Set(items.map((entry) => entry.id)),
    matched: scores.size,
    items,
    place,
    blocks: ranks,
    reordered: sorted.some(([, block], rank) => block.first !== rank),
  };
}

interface CommandProps extends Omit<React.ComponentProps<"div">, "onValueChange" | "defaultValue"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  shouldFilter?: boolean;
  /**
   * Scores an item for the search: 0 hides it, and higher scores rank it higher. Without it,
   * the letters typed must appear in order in the item's text, value or keywords, and the
   * closest matches come first.
   */
  filter?: CommandFilter;
  loop?: boolean;
  label?: string;
}
function Command({
  className,
  children,
  value,
  defaultValue = "",
  onValueChange,
  shouldFilter = true,
  filter,
  loop = false,
  label,
  onKeyDown,
  ...props
}: CommandProps) {
  const [query, setQuery] = React.useState("");
  const [active, setActive] = React.useState(defaultValue);
  const [entries, setEntries] = React.useState<ReadonlyMap<string, CommandEntry>>(new Map());
  const register = React.useCallback((key: string, entry: CommandEntry | null) => {
    setEntries((current) => {
      const previous = current.get(key);
      if (!entry && !previous) return current;
      if (
        entry &&
        previous &&
        entry.value === previous.value &&
        entry.label === previous.label &&
        entry.disabled === previous.disabled &&
        entry.id === previous.id &&
        entry.order === previous.order &&
        entry.group === previous.group &&
        entry.forceMount === previous.forceMount &&
        entry.keywords.join("\0") === previous.keywords.join("\0")
      )
        return current;
      const next = new Map(current);
      if (entry) next.set(key, entry);
      else next.delete(key);
      return next;
    });
  }, []);
  const orderedEntries = React.useMemo(
    () => [...entries.values()].sort((a, b) => a.order - b.order),
    [entries],
  );
  const ranking = React.useMemo(
    () => rankEntries(orderedEntries, query, shouldFilter, filter),
    [orderedEntries, query, shouldFilter, filter],
  );
  const context = React.useMemo(
    () => ({
      query,
      setQuery,
      active: value ?? active,
      entries,
      ranking,
      register,
    }),
    [query, value, active, entries, ranking, register],
  );
  const items = React.useMemo(() => ranking.items.map((entry) => entry.value), [ranking]);
  return (
    <CommandContext.Provider value={context}>
      <Autocomplete.Root<string>
        inline
        open
        mode="none"
        autoHighlight={value === undefined ? "always" : false}
        keepHighlight
        loopFocus={loop}
        items={items}
        filter={null}
        value={query}
        onValueChange={(next, details) => {
          if (details.reason === "item-press") details.cancel();
          else setQuery(next);
        }}
        onItemHighlighted={(next, details) => {
          if (next !== undefined && (value === undefined || details.reason !== "none")) {
            setActive(next);
            onValueChange?.(next);
          }
        }}
      >
        <div
          data-slot="command"
          cmdk-root=""
          aria-label={label}
          className={cn(
            "flex size-full flex-col overflow-hidden rounded-xl bg-popover p-1 text-popover-foreground",
            className,
          )}
          onKeyDownCapture={(event) => {
            onKeyDown?.(event);
            if (
              event.defaultPrevented ||
              value === undefined ||
              event.nativeEvent.isComposing ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey
            )
              return;
            const choices = ranking.items.filter((entry) => !entry.disabled);
            const current = choices.findIndex((entry) => entry.value === value);
            let next = current;
            switch (event.key) {
              case "ArrowDown":
                next = current + 1;
                break;
              case "ArrowUp":
                next = current < 0 ? choices.length - 1 : current - 1;
                break;
              case "Home":
                next = 0;
                break;
              case "End":
                next = choices.length - 1;
                break;
              case "Enter":
                if (event.shiftKey || current < 0) return;
                event.preventDefault();
                event.stopPropagation();
                document.getElementById(choices[current]!.id)?.click();
                return;
              default:
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (!choices.length) return;
            next = loop
              ? (next + choices.length) % choices.length
              : Math.max(0, Math.min(next, choices.length - 1));
            onValueChange?.(choices[next]!.value);
          }}
          {...props}
        >
          {children}
        </div>
      </Autocomplete.Root>
    </CommandContext.Provider>
  );
}
function CommandDialog({
  title = "Command Palette",
  description = "Search for a command to run",
  children,
  className,
  showCloseButton = false,
  onCloseAutoFocus,
  ...props
}: Omit<React.ComponentProps<typeof Dialog>, "children"> & {
  children?: React.ReactNode;
  title?: string;
  description?: string;
  className?: string;
  showCloseButton?: boolean;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dialog {...props}>
      <DialogContent
        className={cn("top-1/3 translate-y-0 overflow-hidden rounded-xl p-0", className)}
        showCloseButton={showCloseButton}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
/**
 * As the query changes, Base UI scrolls the nearest scrolling ancestor of an inline list back to
 * its top. A short command list does not scroll itself, so that ancestor can be the page. Keep
 * everything outside the command where it was; the list inside still resets.
 */
function keepOuterScroll(input: HTMLElement) {
  const saved: [HTMLElement, number][] = [];
  for (let node = input.closest("[cmdk-root]")?.parentElement; node; node = node.parentElement)
    if (node.scrollTop) saved.push([node, node.scrollTop]);
  if (!saved.length) return;
  queueMicrotask(() => {
    for (const [node, top] of saved) if (node.scrollTop !== top) node.scrollTop = top;
  });
}
interface CommandInputProps extends Omit<React.ComponentProps<"input">, "onChange"> {
  onValueChange?: (value: string) => void;
}
function CommandInput({ className, value, onValueChange, ...props }: CommandInputProps) {
  const context = useCommand();
  React.useLayoutEffect(() => {
    if (value !== undefined) context.setQuery(String(value));
  }, [value, context.setQuery]);
  const activeId = [...context.entries.values()].find(
    (entry) => entry.value === context.active,
  )?.id;
  return (
    <div data-slot="command-input-wrapper" className="p-1 pb-0">
      <InputGroup className="h-8 rounded-lg border-input/30 bg-input/30 shadow-none">
        <Autocomplete.Input
          cmdk-input=""
          data-slot="command-input"
          aria-activedescendant={activeId}
          className={cn(
            "w-full text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
          {...props}
          onChange={(event) => {
            keepOuterScroll(event.currentTarget);
            context.setQuery(event.target.value);
            onValueChange?.(event.target.value);
          }}
        />
        <InputGroupAddon>
          <SearchIcon className="size-4 shrink-0 opacity-50" />
        </InputGroupAddon>
      </InputGroup>
    </div>
  );
}
function CommandList({ className, ...props }: React.ComponentProps<"div">) {
  const context = useCommand();
  const activeId = [...context.entries.values()].find(
    (entry) => entry.value === context.active,
  )?.id;
  return (
    <Autocomplete.List
      cmdk-list=""
      data-slot="command-list"
      aria-activedescendant={activeId}
      // A flex column, so that a query can show its blocks best first with `order`. Children
      // that are not ranked (the empty message, a note) stay above the ones that are.
      className={cn(
        "no-scrollbar flex max-h-72 scroll-py-1 flex-col overflow-x-hidden overflow-y-auto outline-none *:order-first *:shrink-0",
        className,
      )}
      {...props}
    />
  );
}
function CommandEmpty({ className, children, ...props }: React.ComponentProps<"div">) {
  const context = useCommand();
  const empty = context.ranking.matched === 0;
  return (
    <div
      data-slot="command-empty"
      role="status"
      className={empty ? cn("py-6 text-center text-sm", className) : "sr-only"}
      {...props}
    >
      {empty ? children : null}
    </div>
  );
}
/**
 * While a query leaves none of its items showing, a group hides, heading and all. A group with no
 * `CommandItem` of its own is left alone. While a query ranks the list, the group with the best
 * match comes first.
 */
function CommandGroup({
  className,
  heading,
  children,
  hidden,
  style,
  ...props
}: React.ComponentProps<"div"> & { heading?: React.ReactNode }) {
  const context = useCommand();
  const key = React.useId();
  const { ranking } = context;
  const rank = ranking.blocks.get(key);
  const empty =
    ranking.active &&
    rank === undefined &&
    [...context.entries.values()].some((entry) => entry.group === key);
  return (
    <Autocomplete.Group
      cmdk-group=""
      data-slot="command-group"
      data-command-block={key}
      data-empty={empty || undefined}
      hidden={hidden || empty || undefined}
      className={cn("flex flex-col overflow-hidden p-1 text-foreground", className)}
      style={ranking.active && rank !== undefined ? { ...style, order: 2 * rank } : style}
      {...props}
    >
      {heading && (
        <Autocomplete.GroupLabel
          cmdk-group-heading=""
          className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
        >
          {heading}
        </Autocomplete.GroupLabel>
      )}
      <CommandGroupContext.Provider value={key}>{children}</CommandGroupContext.Provider>
    </Autocomplete.Group>
  );
}
/**
 * While a query narrows the list, a separator shows only between two blocks (groups, or items
 * outside a group) that still show. In source order it stays with the block after it, so a
 * group that drops out takes its separator with it. Once ranking has moved the blocks, the
 * separators fill the gaps between them in turn. `alwaysRender` keeps it regardless.
 */
function CommandSeparator({
  className,
  alwaysRender = false,
  hidden,
  style,
  ref,
  ...props
}: React.ComponentProps<"div"> & { alwaysRender?: boolean }) {
  const { ranking } = useCommand();
  const element = React.useRef<HTMLDivElement | null>(null);
  // Its place among the separators, and the blocks after it in source order.
  const [slot, setSlot] = React.useState<{ index: number; after: string }>({
    index: -1,
    after: "",
  });
  // Where the separator sits among its siblings is only known once rendered: read the DOM.
  React.useLayoutEffect(() => {
    const node = element.current;
    if (!node) return;
    const all = node.closest("[cmdk-root]")?.querySelectorAll('[data-slot="command-separator"]');
    const index = all ? [...all].indexOf(node) : -1;
    const after: string[] = [];
    for (let sibling = node.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
      const block = sibling.getAttribute("data-command-block");
      if (block) after.push(block);
    }
    if (index !== slot.index || after.join("\0") !== slot.after)
      setSlot({ index, after: after.join("\0") });
  });
  let shown = true;
  let order: number | undefined;
  if (ranking.active) {
    if (ranking.reordered) {
      shown = slot.index >= 0 && slot.index < ranking.blocks.size - 1;
      order = 2 * slot.index + 1;
    } else {
      // Blocks keep source order: sit just before the first block after it that shows.
      const after = slot.after ? slot.after.split("\0") : [];
      const next = after.find((block) => ranking.blocks.has(block));
      const rank = next === undefined ? ranking.blocks.size : ranking.blocks.get(next)!;
      shown = next !== undefined && next === after[0] && rank > 0;
      order = 2 * rank - 1;
    }
    if (alwaysRender) shown = true;
  }
  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      element.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  return (
    <div
      ref={setRef}
      role="separator"
      data-slot="command-separator"
      hidden={hidden || !shown || undefined}
      className={cn("-mx-1 h-px bg-border", className)}
      style={order === undefined ? style : { ...style, order }}
      {...props}
    />
  );
}
interface CommandItemProps extends Omit<React.ComponentProps<"div">, "onSelect"> {
  value?: string;
  keywords?: string[];
  disabled?: boolean;
  onSelect?: (value: string) => void;
  forceMount?: boolean;
}
function CommandItem({
  className,
  children,
  value,
  keywords = [],
  disabled = false,
  onSelect,
  forceMount = false,
  ref,
  id: suppliedId,
  onClick,
  style,
  ...props
}: CommandItemProps) {
  const context = useCommand();
  const group = React.useContext(CommandGroupContext);
  const key = React.useId();
  const id = suppliedId ?? `command-${key.replaceAll(":", "")}`;
  const element = React.useRef<HTMLDivElement | null>(null);
  const [label, setLabel] = React.useState(value ?? "");
  const resolved = value ?? label;
  const entry = { value: resolved, label, keywords, disabled, id, order: -1, group, forceMount };
  React.useLayoutEffect(() => {
    const text = element.current?.textContent?.trim() ?? value ?? "";
    if (text !== label) setLabel(text);
    // Source order, counting the items a query hides as well as those that show.
    const siblings = element.current
      ?.closest("[cmdk-root]")
      ?.querySelectorAll("[data-command-entry]");
    const order = siblings ? [...siblings].indexOf(element.current!) : -1;
    context.register(key, { ...entry, label: text, value: value ?? text, order });
  });
  React.useLayoutEffect(() => () => context.register(key, null), [key, context.register]);
  const setRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      element.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );
  const { ranking } = context;
  // Before it has registered, an item shows only while no query is narrowing the list.
  const hidden = !forceMount && ranking.active && !ranking.shown.has(id);
  const index = ranking.items.findIndex((item) => item.id === id);
  const block = group === null ? blockOf({ group, id }) : undefined;
  if (hidden)
    return (
      <div hidden ref={setRef} data-command-entry="" data-command-block={block}>
        {children}
      </div>
    );
  const place = ranking.active
    ? group === null
      ? ranking.blocks.get(blockOf({ group, id }))
      : ranking.place.get(id)
    : undefined;
  return (
    <Autocomplete.Item
      render={<div id={id} />}
      ref={setRef}
      value={resolved}
      index={index < 0 ? undefined : index}
      disabled={disabled}
      data-command-entry=""
      data-command-block={block}
      style={place === undefined ? style : { ...style, order: group === null ? 2 * place : place }}
      cmdk-item=""
      data-slot="command-item"
      data-value={resolved}
      data-selected={context.active === resolved}
      aria-selected={context.active === resolved}
      data-disabled={disabled}
      className={cn(
        "group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-muted data-[selected=true]:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented && !disabled) onSelect?.(resolved);
      }}
    >
      {children}
    </Autocomplete.Item>
  );
}
function CommandShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn("ms-auto text-xs tracking-widest text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
};
