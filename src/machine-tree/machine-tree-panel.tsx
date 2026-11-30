import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "../components/ui/sonner.js";
import {
  ArrowRight,
  ArrowUpRight,
  CircleDot,
  CircleCheck,
  Copy,
  Lock,
  Play,
  Zap,
} from "lucide-react";
import {
  isTimedMachineTransition,
  machineTransitionEvent,
  machineTransitionTrigger,
  machineTreeAncestors,
  resolveMachineTreeSource,
  spokenMachineDelay,
  spokenMachineTransitionTrigger,
  type MachineDocument,
  type MachineGraph,
  type MachineScenario,
  type MachineTransition,
  type MachineTreeModel,
  type MachineTreeRow,
} from "../core/index.js";
import { MachineTimerIcon } from "../machine-shared/machine-meta.js";
import { cn } from "../lib/utils.js";
import { motionTokens } from "../lib/motion.js";
import { Button } from "../components/ui/button.js";
import { Kbd } from "../components/ui/kbd.js";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs.js";
import { ScrollArea } from "../components/ui/scroll-area.js";
import { MachineSheet, sheetTabClass, sheetTabListClass } from "../machine-shared/machine-sheet.js";
import { describeSend, KEY } from "../machine-shared/machine-copy.js";
import { useTreeBase } from "./machine-tree-controller.js";
import { useTreeLayout } from "./machine-tree-layout.js";
import {
  changeOf,
  isAutomaticRoute,
  kindLabel,
  reasonOf,
  routeStateOf,
  type MachineTreeChange,
} from "./machine-tree-logic.js";
import { useTreeNavigation } from "./machine-tree-navigation.js";
import { useTreeSimulation } from "./machine-tree-run.js";
import { useTree } from "./machine-tree-store.js";
import { useShortcutLabel } from "../lib/platform.js";
import { SimulationTab } from "./machine-tree-simulation.js";
import type { MachineTreePanelTab } from "./machine-tree.js";
import {
  MachineInspectionPanel,
  MachinePresentationDetails,
} from "../machine-shared/machine-inspection-panel.js";

/**
 * Details / Simulation / Code. A side panel on desktop; on phones the shared non-modal
 * `MachineSheet` (machine-shared), the same sheet Machine Graph uses, so the two can't drift.
 */
export function MachineTreePanel() {
  const { document, scenarios, rootGraph, topology } = useTreeBase();
  const { isPhone, panel, snap, setSnap, setPanel, setSheetInset, panelTab, setPanelTab } =
    useTreeLayout();
  const { restoreFocus, selected, revealFromPanel } = useTreeNavigation();
  const run = useTreeSimulation();
  const onTab = React.useCallback(
    (value: string) => setPanelTab(value as MachineTreePanelTab),
    [setPanelTab],
  );
  const body = (
    <PanelBody
      selected={selected}
      onReveal={revealFromPanel}
      document={document}
      scenarios={scenarios}
      rootGraph={rootGraph}
      topology={topology}
      contexts={run.contexts}
      onStart={run.start}
      onStop={run.stop}
      touch={isPhone}
    />
  );
  if (isPhone)
    return (
      // `contents`: the Tabs root only joins the bar's list and the panels; the sheet positions itself.
      <Tabs value={panelTab} onValueChange={onTab} className="contents">
        <MachineSheet
          open={panel}
          onOpenChange={setPanel}
          snap={snap}
          onSnapChange={setSnap}
          // Keeps scroll targets and the Back pill above the sheet (canvas + navigation read it).
          onOcclusionChange={setSheetInset}
          // The tree keeps focus where the user is: opening the sheet never pulls it off the row.
          autoFocus={false}
          returnFocus={restoreFocus}
          // A new subject (another selection, another tab) starts at the top.
          scrollKey={panelTab === "details" ? `details:${selected ?? ""}` : panelTab}
          tabs={<PanelTabs sheet />}
        >
          {body}
        </MachineSheet>
      </Tabs>
    );
  return (
    // Width snaps once (one reflow), content slides in.
    <AnimatePresence initial={false}>
      {panel && (
        <motion.aside
          key="panel"
          aria-label="Inspector"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: motionTokens.instant }}
          transition={motionTokens.quick}
          className="w-[19.5rem] shrink-0 overflow-hidden border-s border-hairline bg-surface"
        >
          <motion.div
            initial={{ y: 4 }}
            animate={{ y: 0 }}
            transition={motionTokens.base}
            className="h-full"
          >
            <Tabs value={panelTab} onValueChange={onTab} className="flex h-full flex-col gap-0">
              <div className="flex shrink-0 items-center gap-1 border-b border-hairline px-2 py-1.5">
                <PanelTabs sheet={false} />
              </div>
              <ScrollArea className="min-h-0 flex-1">{body}</ScrollArea>
            </Tabs>
          </motion.div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}

/* ───────────────────────────── Side panel ───────────────────────────── */

/** The three tab triggers: segmented on desktop, the shared sheet's 44px underline tabs on phones. */
function PanelTabs({ sheet }: { readonly sheet: boolean }) {
  const { inspection } = useTreeBase();
  const trigger = sheet ? sheetTabClass : "text-ui";
  return (
    <TabsList
      variant={sheet ? "line" : "default"}
      className={
        sheet
          ? sheetTabListClass
          : cn("grid h-8 flex-1 coarse:h-11", inspection.session ? "grid-cols-4" : "grid-cols-3")
      }
    >
      <TabsTrigger value="details" className={trigger}>
        Details
      </TabsTrigger>
      <TabsTrigger value="simulation" className={trigger}>
        Simulation
      </TabsTrigger>
      {inspection.session && (
        <TabsTrigger value="runtime" className={trigger}>
          Run
        </TabsTrigger>
      )}
      <TabsTrigger value="code" className={trigger}>
        Code
      </TabsTrigger>
    </TabsList>
  );
}

/** The tab panels. Rendered inside a `<Tabs>` root (the side panel's, or the one around the sheet). */
export const PanelBody = React.memo(function PanelBody({
  selected,
  onReveal,
  document,
  scenarios,
  rootGraph,
  topology,
  contexts,
  onStart,
  onStop,
  touch,
}: {
  readonly selected: string | null;
  readonly onReveal: (id: string) => void;
  readonly document: MachineDocument;
  readonly scenarios: readonly MachineScenario[];
  readonly rootGraph: MachineGraph;
  readonly topology: MachineTreeModel;
  readonly contexts: ReadonlyMap<number, Readonly<Record<string, unknown>>>;
  readonly onStart: () => void;
  readonly onStop: () => void;
  readonly touch: boolean;
}) {
  const { rows, links, changes } = useTree();
  const { inspection, mode, setMode } = useTreeBase();
  const shortcut = useShortcutLabel();
  const row = selected ? rows.get(selected) : undefined;
  const code = React.useMemo(() => JSON.stringify(document, null, 2), [document]);
  return (
    <>
      <TabsContent value="runtime" className="m-0 p-3">
        {mode === "inspect" ? (
          <MachineInspectionPanel
            inspection={inspection}
            onReveal={(machineId, id, type) => {
              const target = topology.rows.find(
                (row) =>
                  row.machineId === machineId &&
                  row.elementId === id &&
                  row.kind === (type === "transition" ? "transition" : "node"),
              );
              if (target) onReveal(target.id);
            }}
          />
        ) : (
          <div className="grid gap-2 text-ui text-muted-foreground">
            <p>Local simulation is separate from supplied observations.</p>
            <Button variant="outline" size="sm" onClick={() => setMode("inspect")}>
              Inspect supplied run
            </Button>
          </div>
        )}
        {row && (
          <MachinePresentationDetails
            presentation={inspection.props.presentation}
            id={row.elementId}
            kind={row.kind === "transition" ? "transition" : "node"}
          />
        )}
      </TabsContent>
      <TabsContent
        value="details"
        className="m-0 p-3 duration-200 data-[state=active]:animate-in data-[state=active]:fade-in-0 max-sm:pt-2"
      >
        {row ? (
          <Details
            key={row.id}
            row={row}
            topology={topology}
            reveal={onReveal}
            links={links}
            rows={rows}
            change={changeOf(row, changes)}
          />
        ) : (
          <p className="text-[12px] leading-4 text-muted-foreground">
            {touch ? (
              "Tap a state or transition to inspect it. Tap a blue target to jump to it."
            ) : (
              <>
                Select a state or transition. <Kbd>{KEY.up}</Kbd> <Kbd>{KEY.down}</Kbd> move,{" "}
                <Kbd>{KEY.left}</Kbd> <Kbd>{KEY.right}</Kbd> fold or enter,{" "}
                <Kbd dir="ltr">{shortcut("mod", KEY.enter)}</Kbd> follows a target,{" "}
                <Kbd dir="ltr">{shortcut("mod", "F")}</Kbd> finds.
              </>
            )}
          </p>
        )}
      </TabsContent>
      <TabsContent
        value="simulation"
        className="m-0 p-3 duration-200 data-[state=active]:animate-in data-[state=active]:fade-in-0 max-sm:pt-2"
      >
        <SimulationTab
          scenarios={scenarios}
          rootGraph={rootGraph}
          contexts={contexts}
          onStart={onStart}
          onStop={onStop}
          touch={touch}
        />
      </TabsContent>
      <TabsContent
        value="code"
        className="m-0 p-3 duration-200 data-[state=active]:animate-in data-[state=active]:fade-in-0 max-sm:pt-2"
      >
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
            machine.json · read-only
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Copy JSON"
            className="coarse:size-11"
            onClick={() =>
              navigator.clipboard?.writeText(code).then(
                () => toast("Copied machine JSON"),
                () => toast("Copy failed"),
              )
            }
          >
            <Copy />
          </Button>
        </div>
        <CodeBlock value={code} />
      </TabsContent>
    </>
  );
});

export function Details({
  row,
  topology,
  reveal,
  links,
  rows,
  change,
}: {
  readonly row: MachineTreeRow;
  readonly topology: MachineTreeModel;
  readonly reveal: (id: string) => void;
  readonly links: ReadonlyMap<string, string>;
  readonly rows: ReadonlyMap<string, MachineTreeRow>;
  /** Comparing versions: how the state differs from the other version (the `changes` prop). */
  readonly change?: MachineTreeChange | undefined;
}) {
  const kind = kindLabel(row, rows.get(row.parentId ?? ""));
  const link = (id: string | undefined, fallback: string) => {
    const target = id ? rows.get(id) : undefined;
    return target ? (
      // A coarse hit area without a taller row, so link rows keep the same rhythm as text rows.
      <button
        type="button"
        dir="auto"
        className="mt-hit text-start text-signal hover:underline"
        onClick={() => reveal(target.id)}
      >
        {isAutomaticRoute(target) ? "automatic" : target.label}
      </button>
    ) : (
      <span className="text-[color-mix(in_oklab,var(--warning)_62%,var(--foreground))]">
        {fallback} (missing)
      </span>
    );
  };
  const incoming = React.useMemo(
    () =>
      row.kind === "node"
        ? topology.rows.filter((r) => r.kind === "transition" && links.get(r.id) === row.id)
        : [],
    [row, topology, links],
  );
  const outgoing = row.childIds.filter((id) => rows.get(id)?.kind === "transition");
  // Transitions a state answers through its containers (statechart inheritance), nearest first:
  // at "Specialist process", CLOSE from "Open case" fires too and belongs in this list.
  const inherited = React.useMemo(() => {
    if (row.kind !== "node") return [];
    const groups: { readonly from: MachineTreeRow; readonly routes: readonly MachineTreeRow[] }[] =
      [];
    for (const id of [...machineTreeAncestors(topology, row.id)].reverse()) {
      const ancestor = rows.get(id);
      if (ancestor?.kind !== "node" || ancestor.machineId !== row.machineId) continue;
      const routes = ancestor.childIds
        .map((child) => rows.get(child))
        .filter((child): child is MachineTreeRow => child?.kind === "transition");
      if (routes.length) groups.push({ from: ancestor, routes });
    }
    return groups;
  }, [row, topology, rows]);
  const inheritedCount = inherited.reduce((n, group) => n + group.routes.length, 0);
  const source = row.transition ? resolveMachineTreeSource(topology, row.id) : undefined;
  return (
    <div className="animate-in fade-in-0 duration-200">
      <div className="mb-3">
        <div className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
          {kind}
        </div>
        <div dir="auto" className="mt-0.5 text-[15px] font-semibold break-words">
          {isAutomaticRoute(row) ? "automatic" : row.label}
        </div>
        {(row.node?.description || row.transition?.description) && (
          <p dir="auto" className="mt-1 text-[12px] leading-4 text-muted-foreground">
            {row.node?.description ?? row.transition?.description}
          </p>
        )}
      </div>
      {/* Baseline-aligned so a taller (coarse) link button doesn't drop below its label. */}
      <dl className="grid grid-cols-[5rem_1fr] items-baseline gap-x-2 gap-y-1.5 font-mono text-[11.5px] [&_dd]:min-w-0 [&_dd]:break-words [&_dt]:text-muted-foreground">
        {row.transition && (
          <>
            <dt>from</dt>
            <dd>{link(source?.id, row.transition.sourceId)}</dd>
            <dt>to</dt>
            <dd>{link(links.get(row.id), row.transition.targetId)}</dd>
            {row.transition.after?.trim() && (
              <>
                <dt>after</dt>
                <dd>{spokenMachineDelay(row.transition.after)}</dd>
              </>
            )}
            {row.transition.guard && (
              <>
                <dt>guard</dt>
                <dd>{row.transition.guard}</dd>
              </>
            )}
            {row.transition.actions?.length ? (
              <>
                <dt>actions</dt>
                <dd>{row.transition.actions.join(", ")}</dd>
              </>
            ) : null}
            {row.transition.internal && (
              <>
                <dt>mode</dt>
                <dd>internal</dd>
              </>
            )}
          </>
        )}
        {row.node && (
          <>
            {row.region ? (
              // A region has no id in the machine: it is a named box around some of its states.
              <>
                <dt>holds</dt>
                <dd>{row.region.memberIds.length} states, for reading only</dd>
              </>
            ) : (
              <>
                <dt>id</dt>
                <dd>{row.node.id}</dd>
              </>
            )}
            {change && (
              <>
                <dt>change</dt>
                <dd>{change}</dd>
              </>
            )}
            {row.node.meta && (
              // What the state does, in full: the card only has room for the start of it.
              <>
                <dt>meta</dt>
                <dd dir="auto" data-mt-meta-full="">
                  <b className="font-semibold">{row.node.meta.kind}</b>
                  {row.node.meta.summary ? ` · ${row.node.meta.summary}` : ""}
                </dd>
                {row.node.meta.details?.map((detail, index) => (
                  <React.Fragment key={index}>
                    <dt dir="auto" className="break-words">
                      {detail.label}
                    </dt>
                    <dd dir="auto" className="whitespace-pre-wrap">
                      {detail.value}
                    </dd>
                  </React.Fragment>
                ))}
              </>
            )}
            {row.node.tags?.length ? (
              <>
                <dt>tags</dt>
                <dd>{row.node.tags.join(", ")}</dd>
              </>
            ) : null}
            {row.node.entry?.length ? (
              <>
                <dt>entry</dt>
                <dd>{row.node.entry.join(", ")}</dd>
              </>
            ) : null}
            {row.node.exit?.length ? (
              <>
                <dt>exit</dt>
                <dd>{row.node.exit.join(", ")}</dd>
              </>
            ) : null}
            {row.node.kind === "submachine" && (
              <>
                <dt>machine</dt>
                <dd>{link(links.get(row.id), row.node.machineId ?? "—")}</dd>
              </>
            )}
          </>
        )}
        {row.kind === "machine" && (
          <>
            <dt>id</dt>
            <dd>{row.machineId}</dd>
          </>
        )}
      </dl>
      {row.transition && <RouteStatus row={row} reveal={reveal} />}
      {row.kind === "node" &&
        (incoming.length > 0 || outgoing.length > 0 || inheritedCount > 0) && (
          <div className="mt-4 grid gap-3">
            {[
              ["Outgoing", outgoing.map((id) => rows.get(id)!)],
              ["Incoming", incoming],
            ].map(([title, list]) =>
              (list as MachineTreeRow[]).length ? (
                <section key={title as string}>
                  <h3 className="mb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                    {title as string} · <bdi>{(list as MachineTreeRow[]).length}</bdi>
                  </h3>
                  <ul className="grid gap-0.5 font-mono text-[11px]">
                    {(list as MachineTreeRow[]).map((t) =>
                      title === "Outgoing" ? (
                        <OutgoingRoute key={t.id} route={t} reveal={reveal} />
                      ) : (
                        <li key={t.id}>
                          <button
                            type="button"
                            onClick={() => reveal(t.id)}
                            className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-start transition-colors hover:bg-muted coarse:min-h-11"
                          >
                            <span
                              className={cn(
                                "font-semibold",
                                isAutomaticRoute(t) && "font-normal text-muted-foreground italic",
                              )}
                            >
                              <RouteTrigger transition={t.transition} />
                            </span>
                            <ArrowRight
                              aria-hidden
                              className="size-3 shrink-0 text-muted-foreground rtl:rotate-180"
                            />
                            <span dir="auto" className="truncate text-muted-foreground">
                              from {rows.get(t.parentId ?? "")?.label ?? "?"}
                            </span>
                          </button>
                        </li>
                      ),
                    )}
                  </ul>
                </section>
              ) : null,
            )}
            {inheritedCount > 0 && (
              <section>
                <h3 className="mb-1 text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                  Inherited · <bdi>{inheritedCount}</bdi>
                </h3>
                <div className="grid gap-1.5">
                  {inherited.map(({ from, routes }) => (
                    <div key={from.id}>
                      <div className="mb-0.5 ps-1.5 text-[11px] text-muted-foreground">
                        from{" "}
                        <button
                          type="button"
                          dir="auto"
                          className="mt-hit text-start text-foreground hover:underline"
                          onClick={() => reveal(from.id)}
                        >
                          {from.label}
                        </button>
                      </div>
                      <ul className="grid gap-0.5 font-mono text-[11px]">
                        {routes.map((t) => (
                          <OutgoingRoute key={t.id} route={t} reveal={reveal} from={from.label} />
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
    </div>
  );
}

/** A route's trigger in Details: its event, a timed route's timer icon and delay, or "automatic". */
function RouteTrigger({ transition }: { readonly transition: MachineTransition | undefined }) {
  const trigger = transition ? machineTransitionTrigger(transition) : "";
  if (!trigger) return <>automatic</>;
  return transition && isTimedMachineTransition(transition) ? (
    <span data-timed={transition.after!.trim()} className="inline-flex items-center gap-1">
      <MachineTimerIcon aria-hidden className="size-3 shrink-0" />
      {trigger}
    </span>
  ) : (
    <>{trigger}</>
  );
}

/**
 * One outgoing route in Details. While simulating it carries the same live status as the tree
 * (⚡ enabled with a Send button, 🔒 blocked with its reason); the row itself still goes to the route.
 */
function OutgoingRoute({
  route,
  reveal,
  from,
}: {
  readonly route: MachineTreeRow;
  readonly reveal: (id: string) => void;
  readonly from?: string;
}) {
  const { sim, rootMachineId, rows, links, sendEvent } = useTree();
  const t = route.transition;
  const state = routeStateOf(route, sim, rootMachineId);
  // The event that fires it (a timed route's is "after 24h"); its name says the delay in words.
  const event = t ? machineTransitionEvent(t) : "";
  const spoken = (t && spokenMachineTransitionTrigger(t)) || "automatic";
  const target = rows.get(links.get(route.id) ?? "")?.label ?? t?.targetId;
  const reason = state === "blocked" ? reasonOf(route, state, sim) : "";
  return (
    <li className="grid gap-0.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => reveal(route.id)}
          aria-label={`${spoken} to ${target}${from ? `, inherited from ${from}` : ""}${state === "enabled" ? ", enabled" : state === "blocked" ? `, ${reason}` : ""}`}
          className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-start transition-colors hover:bg-muted coarse:min-h-11"
        >
          {state === "enabled" && (
            <Zap aria-hidden className="size-3 shrink-0 fill-current text-signal" />
          )}
          {state === "blocked" && <Lock aria-hidden className="size-3 shrink-0 text-warning" />}
          <span
            className={cn(
              "font-semibold",
              !event && "font-normal text-muted-foreground italic",
              state === "enabled" && "text-signal",
              state === "inactive" && "font-medium text-muted-foreground",
            )}
          >
            <RouteTrigger transition={t} />
          </span>
          <ArrowRight
            aria-hidden
            className="size-3 shrink-0 text-muted-foreground rtl:rotate-180"
          />
          <span dir="auto" className="truncate text-muted-foreground">
            {target}
          </span>
        </button>
        {state === "enabled" && event && (
          <Button
            size="xs"
            variant="outline"
            className="shrink-0 border-signal/50 font-mono text-[10.5px] text-signal coarse:h-11"
            aria-label={`Send ${event}`}
            onClick={() => sendEvent(event)}
          >
            <Zap className="fill-current" /> Send
          </Button>
        )}
      </div>
      {reason && (
        <p className="ps-6 font-sans text-[11px] leading-4 text-[color-mix(in_oklab,var(--warning)_62%,var(--foreground))]">
          {reason}
        </p>
      )}
    </li>
  );
}

/**
 * While simulating: can this route fire right now, why not, and the one-tap fix. A focus zone:
 * when its button unmounts (the card flips to "Just taken"), focus lands on the card's next
 * action ("Go to …") instead of falling to <body>.
 */
function RouteStatus({
  row,
  reveal,
}: {
  readonly row: MachineTreeRow;
  readonly reveal: (id: string) => void;
}) {
  const { sim, rootMachineId, sendEvent, applyFix, setPreview, rows, links, handoff } = useTree();
  const state = routeStateOf(row, sim, rootMachineId);
  if (state === "idle" || !row.transition) return null;
  const t = row.transition;
  const reason = reasonOf(row, state, sim);
  const fixes = state === "blocked" ? (sim.fixes.get(t.id) ?? []) : [];
  const taken = sim.taken.has(t.id);
  const targetRow = rows.get(links.get(row.id) ?? "");
  const target = targetRow?.label ?? t.targetId;
  const justTaken = taken && state === "inactive";
  const event = machineTransitionEvent(t);
  const preview = state === "enabled" && event ? sim.previewOf(event) : undefined;
  const title =
    state === "enabled"
      ? "Enabled"
      : state === "blocked"
        ? "Blocked"
        : justTaken
          ? "Just taken"
          : sim.error !== null
            ? "Run stopped"
            : "Not available";
  return (
    <div
      role="group"
      aria-label={`Simulation status: ${title}`}
      tabIndex={-1}
      data-mt-zone=""
      className="mt-3 rounded-lg border border-hairline bg-muted/30 p-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="flex items-start gap-2">
        {state === "enabled" ? (
          <Zap aria-hidden className="mt-0.5 size-3.5 shrink-0 fill-current text-signal" />
        ) : state === "blocked" ? (
          <Lock aria-hidden className="mt-0.5 size-3.5 shrink-0 text-warning" />
        ) : justTaken ? (
          <CircleCheck aria-hidden className="mt-0.5 size-3.5 shrink-0 text-signal" />
        ) : (
          <CircleDot aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[10px] tracking-wide text-muted-foreground uppercase">
            {title}
            {taken && !justTaken && " · just taken"}
          </div>
          <p className="mt-0.5 text-[12px] leading-4">
            {state === "enabled"
              ? `${event} can fire now with the current payload${preview ? ` → ${preview.to.join(", ")}` : ""}.`
              : justTaken
                ? `${describeSend(event || "Automatic transition", [target])}.`
                : reason}
          </p>
        </div>
      </div>
      {state === "enabled" && event && (
        <Button
          size="xs"
          className="mt-2 coarse:h-11"
          onClick={() => sendEvent(event)}
          onPointerEnter={() => setPreview(event)}
          onPointerLeave={() => setPreview(null)}
          onFocus={() => !handoff.active && setPreview(event)}
          onBlur={() => setPreview(null)}
        >
          <Zap className="fill-current" /> Send {event}
        </Button>
      )}
      {fixes.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {fixes.map((fix) => (
            <Button
              key={fix.text}
              variant="outline"
              size="xs"
              className="font-mono text-[10.5px] coarse:h-11"
              onClick={() => applyFix(fix)}
            >
              <Play className="fill-current" /> Try with {fix.label}
            </Button>
          ))}
        </div>
      )}
      {justTaken && targetRow && (
        <Button
          data-mt-prefer=""
          variant="ghost"
          size="xs"
          className="mt-2 -ms-1.5 text-signal coarse:h-11"
          onClick={() => reveal(targetRow.id)}
        >
          Go to <span dir="auto">{target}</span>
          <ArrowUpRight aria-hidden className="rtl:-scale-x-100" />
        </Button>
      )}
    </div>
  );
}

/** Minimal JSON highlighter (keys, strings, numbers, literals). Text-only; never HTML. */
export function CodeBlock({ value }: { readonly value: string }) {
  const tokens = React.useMemo(() => {
    const out: { text: string; kind: string }[] = [];
    const pattern =
      /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)|([{}[\],])/g;
    let last = 0;
    for (let match = pattern.exec(value); match; match = pattern.exec(value)) {
      if (match.index > last) out.push({ text: value.slice(last, match.index), kind: "plain" });
      if (match[1]) {
        out.push({ text: match[1], kind: match[2] ? "key" : "string" });
        if (match[2]) out.push({ text: match[2], kind: "plain" });
      } else if (match[3]) out.push({ text: match[3], kind: "literal" });
      else if (match[4]) out.push({ text: match[4], kind: "number" });
      else out.push({ text: match[5]!, kind: "punct" });
      last = pattern.lastIndex;
    }
    out.push({ text: value.slice(last), kind: "plain" });
    return out;
  }, [value]);
  return (
    <pre
      dir="ltr"
      className="overflow-x-auto rounded-lg border bg-muted/30 p-2.5 font-mono text-[11px] leading-[1.55]"
    >
      {tokens.map((token, index) => (
        <span
          key={index}
          className={cn(
            token.kind === "key" && "text-foreground",
            token.kind === "string" &&
              "text-[oklch(0.55_0.13_150)] dark:text-[oklch(0.78_0.12_150)]",
            token.kind === "number" && "text-[oklch(0.58_0.16_50)] dark:text-[oklch(0.8_0.13_60)]",
            token.kind === "literal" && "text-signal",
            (token.kind === "punct" || token.kind === "plain") && "text-muted-foreground",
          )}
        >
          {token.text}
        </span>
      ))}
    </pre>
  );
}
