# Machine Tree

The polished hierarchy view is `MachineTree` from
`@samhagman/fast-ux-kit/machine-tree`. It draws each container's states as a flow
outline, top to bottom in the order the machine moves through them, with shared
shadcn-style controls and Base UI. It does not import the canvas or ELK.

```tsx
import { MachineTree } from "@samhagman/fast-ux-kit/machine-tree";
import { machineTreeRowId } from "@samhagman/fast-ux-kit/machine";
import "@samhagman/fast-ux-kit/tokens.css";
import "@samhagman/fast-ux-kit/machine-tree.css";

<MachineTree
  document={document}
  inspectionSession={session}
  defaultFocusedRowId={machineTreeRowId("node", document.rootId, "packing")}
/>;
```

Use the same [inspection session and controls](MACHINE_INSPECTION.md) as the
polished canvas. The Run panel includes the shared timeline, observation-specific
pending work, optional diagnostics and app actions. Exact active leaves have a
rail and dot; ancestors communicate activity within, including hidden active
leaves when folded. Inspect run never sends a local simulation event.

`mode`, `defaultMode` and `onModeChange` use `view | simulate | inspect`. Without
an explicit default, supplying an inspection session starts in inspect. Local
simulation and supplied observations stay separate. Passing the existing
`simulation` prop still shares a local run with another view; inspecting a host
run hides that local run without stopping the host-owned simulation. When mode is
controlled, the app must accept a requested simulation mode before execution can
start. A refused mode proposal does not start the interpreter.

Selection uses `selectedId` / `defaultSelectedId` / `onSelectedChange`; folding
uses `collapsedIds` / `defaultCollapsedIds` / `onCollapsedChange`; search uses
`query` / `defaultQuery` / `onQueryChange`. These use core row IDs, not state IDs.
`activeStates` still presents host activity outside inspection when no local run
is displayed. Existing simulation, panel, search and composition APIs remain.

Focus container shows one container in place. `focusedRowId`,
`defaultFocusedRowId` and `onFocusedRowChange` coordinate that view externally.
It preserves saved folds and selection, normalizes the visible root's ARIA level,
and keeps search global. Full hierarchy restores the full view; breadcrumb
containers navigate the focus. Reveal can request leaving a focused container to
show a target elsewhere, respecting controlled refusal. None of these operations
edits the document or executes a workflow.

### Showing a machine on a page

`chrome="none"` shows only the machine: the flow outline as a picture, with no
toolbar, run footer or panel, and nothing to press but its fold chevrons. The
default, `chrome="full"`, is the workspace.

```tsx
<MachineTree document={document} chrome="none" />
```

The outline is drawn at its own size, then scaled down to fit the box and
centred in it, and refitted when the box resizes. It is never enlarged past its
own size. In a box with a height, it fits both ways. In a box with no set height
(or one with room for the whole outline), only the width scales it, and the box
takes the outline's height at that scale, growing and shrinking with it as
containers fold and unfold. The canvas measures itself as usual, at the box's
width whatever the scale, so a box 520px wide or less stacks the alternatives
first. The box must have a width of its own: in a box sized by its content
(`width: fit-content`), the tree has no width to lay out in.

It sits on the `--surface` colour, with no dot grid behind it. A container's
chevron still folds and unfolds it, by click, tap, Enter or Space, and the
outline is refitted (still never enlarged, still centred). Nothing else scrolls,
pans, selects or takes a click or hover, the wheel and drags reach the page, and
⌘F and ⌘K stay the page's.

The root is one group named "{label} state hierarchy" and described in words, as
Machine Graph's picture is. It is a group rather than an image because an image
cannot hold controls. The rows carry no tree roles and are not tab stops; the
fold buttons are the only tab stops, each a button named "Fold {name}" or
"Unfold {name}" (a container state, or the machine itself) with `aria-expanded`. Folds start from the usual props, so
`defaultCollapsedIds={[]}` opens every region; an inspection session or
`activeStates` still marks where the run is.

One page can hold as many trees as it likes, in either chrome. Every element id a
tree renders is its own, made from React's `useId`, as in Machine Graph: no id
repeats on the page, and each tree's descriptions and labels point inside it.
Studio's Machine Tree page shows two at `?pair`.

### Flow outline

A container's states are placed by how the machine moves through them, not by the
order the document lists them in. Lines are borders: nothing is drawn over content.

```
┌ Review ┐                   a state, then the routes that leave it
├───────────┬───────────┐    alternatives stand side by side; each label heads its column
│ APPROVE   │ REJECT    │
▼           ▼           │
┌ Publishing┐ ┌ Rejected┐│
└───────────┴───────────┘    columns that flow back close into the spine
▼                            a solid arrowhead: the route above leads straight here
┌ Done ┐
```

| What you see                    | What it means                                                   |
| ------------------------------- | --------------------------------------------------------------- |
| A state directly under an arrow | The route above leads there; that route shows no target         |
| A route sitting on the line     | It leads to the state drawn right below it                      |
| A route hanging off by a tick   | It names where it goes                                          |
| `↓ State`                       | The route carries on to that state, drawn further down          |
| Columns                         | Alternatives. A column with no states is the direct route on    |
| A dotted lead-in                | Nothing drawn above leads here; routes from elsewhere meet here |
| `↓ joins`, `↑ joins`            | The route lands on a state other routes also reach              |
| `↺ back to`                     | A loop to a state already passed                                |
| `↗ out to`                      | The route leaves this container                                 |
| `also from`, `routes meet here` | Under a state's name: who else arrives                          |
| `↘ in from`                     | The state is entered from outside its box                       |
| `EVENT from State` under a box  | A route that starts at a state inside that box                  |

Alternatives stand side by side only when there are at least two and each holds at
most five states. A single alternative, or a set with a long one, is stacked
instead: each hangs off the spine under its own label, with its states indented and
a curve back where it flows back.

A canvas 520px wide or less has no room for columns, so it stacks every set of
alternatives the same way, and each route's name is written once. The canvas
measures itself and switches as it crosses 520px; focus and selection stay where
they are. Only the placement of the alternatives changes: the same states are on
the spine at every width, and the stacked routes are listed in the order the
document declares them, as stacked alternatives always are.

`alternatives` chooses the layout. The default, `"auto"`, follows the canvas's
width. A server cannot measure, so `"auto"` renders columns, and a narrow canvas
switches to stacked when it is measured during hydration. `"stacked"` or
`"columns"` keeps one layout at every width. Use `"stacked"` to server-render a
host you know is narrow.

```tsx
<MachineTree document={document} alternatives="stacked" />
```

A state's routes are drawn in the order the document declares them, which is the
order the machine tries them. A guarded route therefore stays above the unguarded
one it falls back to, whichever of the two opens an alternative. A route that
carries on down the spine names its target when other routes are drawn between it
and that state.

```
┌ Work ┐
│  DONE [ready] ↓ Next    tried first: carries on, and names where to
├─ DONE                   otherwise: the alternative's label
│    ▼
│   ┌ Review ┐            its states, indented
├───╯                     a curve back into the spine
▼
┌ Next ┐
```

Side by side is the exception: columns have no first and last, and the direct route
is always the first column, on the spine.

The first state drawn in a box is where it starts, so there is no separate start
mark. A state's accessible name still says "initial" where the machine declares it.

The DOM keeps the tree's own shape. A state's routes stay inside its tree item and
sibling states stay siblings, so keyboard order is DOM order: a state, its routes,
then the alternatives under it in order. An alternative's label is its source
state's own route row, set over (or, stacked, just above) the states it leads to
with CSS subgrid.

A search, a parallel state's lanes, and a container with duplicate ids or more than
1,000 direct children use the plain wrapping list instead: a flow with states
missing would misstate what leads where.

### Regions

A region is a named group of sibling states drawn as one box. It is for reading:
it never changes how the machine runs, what can be sent, or any state's id.

```ts
const document: MachineDocument = {
  version: 1,
  rootId: "release",
  machines: [
    {
      id: "release",
      label: "Release approval",
      nodes: [
        { id: "publishing", label: "Publishing", kind: "atomic", region: "publish" },
        { id: "retry", label: "Retry available", kind: "atomic", region: "publish" },
      ],
      transitions: [],
      // Optional. The title defaults to the name as words; a region starts shut.
      regions: { publish: { label: "Publish attempt", collapsed: true } },
    },
  ],
};
```

States that share a `region` name under the same parent form one region. A name is
local to its parent; `regions` options apply to that name wherever the graph uses it.
A region is dropped, and its states drawn ungrouped, when it has fewer than two
members, when its parent is a parallel state, or when a member is a note or an
initial pseudo-state.

A shut region is one dashed box with a status line: where the run is inside it, or
how many states it holds. Routes that leave it are listed under it with the state
each one starts from: one route to a row, each with its own tick and where it lands. Regions start shut when the tree owns folding; a host that
passes `collapsedIds` or `defaultCollapsedIds` decides for itself, and a default is
never reported through `onCollapsedChange`.

Resting a mouse pointer on a shut box (a region, or any folded container) floats its
inside over the canvas. The float is for looking: it is outside the tree, inert and
hidden from assistive technology, and changes no fold and no selection. One click on
it opens the box in place. A box too large for the canvas offers "Click to open"
instead. The chevron and the name of a box both toggle it.

A region is an extra row, not a state. `row.region` is set on it, its `node` is a
stand-in that is not in the document, and it is left out of state counts. Every other
row keeps the host's own `node` and `graph`. `planMachineTreeFlow` and
`presentMachineTree` in `/machine` are the pure functions behind this. Machine Graph
and the legacy `MachineTreeView` ignore regions.

### State metadata

A state can say what it does. `meta` on a node is the host's own description: the
kind of state, one line on who or what does the work, and its set-up as label and
value pairs. It is for reading only and never changes how the machine runs.

```ts
{
  id: "review",
  label: "Review",
  kind: "atomic",
  meta: {
    kind: "Ask",
    icon: "person",
    summary: "a release manager answers",
    details: [
      { label: "question", value: "Approve this release?" },
      { label: "via", value: "inbox" },
    ],
  },
}
```

| Where             | What it shows                                             |
| ----------------- | --------------------------------------------------------- |
| The state's card  | The icon and kind, the summary, and the first two details |
| The details panel | Every detail, in full, when the state is selected         |
| Search            | The kind, summary and every detail are searched           |
| A screen reader   | The kind and summary open the state's description         |

`icon` is one of `person`, `agent`, `command`, `feed`, `decision`, `effect`,
`collect`, `event`, `timer`, `branch` or `end`. The words are the host's: the tree
does not work out a kind from a state's name or its routes, so a state with no
`meta` shows none. `validateMachineDocument` reports a malformed `meta` as
`invalid-node-field`. Machine Graph draws the same icon, kind and summary on a
state's box ([What a box says](MACHINE_GRAPH.md#what-a-box-says)); the legacy
`MachineTreeView` ignores it.

### Timed routes

A transition with `after` fires once its source state has been active that long
([Document model](MACHINE_GRAPH.md#document-model)). Its route shows the timer icon (the
one `meta.icon: "timer"` draws) and the delay as written, and says the delay in words:

```ts
{ id: "trial-lapse", sourceId: "trial", targetId: "expired", after: "14d" }
```

| Where             | What it shows                                                    |
| ----------------- | ---------------------------------------------------------------- |
| The route         | The timer icon, then `after 14d`; the pill carries `data-timed`  |
| A screen reader   | "after 14 days, to Expired"                                      |
| The details panel | The trigger with the icon, and `after` with the delay in words   |
| Simulate          | The route is sent by the event `after 14d`, like any other event |

A timed route is never "automatic". A document that wrote the delay as its event name
(`event: "after 14d"`) still runs and reads as it did, but as an ordinary event: no icon,
and the name is said as written. Machine Graph draws the same icon and words on the arrow's
chip ([What an arrow says](MACHINE_GRAPH.md#what-an-arrow-says)).

### Comparing versions

To show two versions of a machine side by side, draw each with its own tree and
pass the host's diff as `changes`: the node ids of that document that were
added, changed or removed. The tree does not diff anything itself.

```tsx
import { MachineTree, type MachineTreeChanges } from "@samhagman/fast-ux-kit/machine-tree";

// vendor-onboarding v1 → v2, from the host's diff.
const before: MachineTreeChanges = { changed: ["securityReview"], removed: ["legalReview"] };
const after: MachineTreeChanges = {
  added: ["financeReview", "routing"],
  changed: ["securityReview"],
};

<div className="grid grid-cols-2 gap-4">
  <MachineTree document={v1} chrome="none" label="Version 1" changes={before} />
  <MachineTree document={v2} chrome="none" label="Version 2" changes={after} />
</div>;
```

| Where             | What it shows                                             |
| ----------------- | --------------------------------------------------------- |
| The state's face  | `data-change` and a 2px edge on its inline start          |
| Beside its name   | "Added", "Changed" or "Removed" (`data-mt-change`)        |
| A screen reader   | "Finance review, state, added"                            |
| The details panel | A `change` fact when the state is selected                |
| `chrome="none"`   | Its description adds "Added: Finance review and Routing." |

The default colours are the kit's `--success` (added), `--warning` (changed) and
`--destructive` (removed), through `--mt-change`. A theme restyles
`[data-mt-face][data-change]` and `[data-mt-change]`. The word is always there,
so the change never rests on colour alone. Ids the document does not have, and
notes, are ignored; an id in two lists keeps the first of added, changed,
removed. Without `changes`, nothing is drawn differently. Only states are marked,
not transitions. Machine Graph and the legacy `MachineTreeView` do not take it.

### Bringing a state into view

`scrollToState` scrolls the tree to a state: a node id, as in `changes`, not a
row id. Give it several and it goes to the first of them in the tree's reading
order, top to bottom as drawn, which the host cannot work out from the document.
Two versions side by side, each opening at its first change:

```tsx
const ids = (c: MachineTreeChanges) => [
  ...(c.added ?? []),
  ...(c.changed ?? []),
  ...(c.removed ?? []),
];

<div className="grid h-96 grid-cols-2 gap-4">
  <MachineTree document={v1} label="Version 1" changes={before} scrollToState={ids(before)} />
  <MachineTree document={v2} label="Version 2" changes={after} scrollToState={ids(after)} />
</div>;
```

When the tree is drawn, and whenever the value changes, the state's folded
ancestors open and the canvas scrolls so the state sits 16px below its top (and
sideways, to its start, if it is out of view). It scrolls the canvas only, never
the page or a scroller around the tree. While the layout settles (a fold opening,
a font loading, the alternatives restacking), it keeps the state there for up to
a second, and stops as soon as the user wheels, touches, clicks or types in the
canvas.

It never selects, moves focus, flashes or announces; for that, use
`useMachineTree().reveal(rowId)`. The value is compared, not the array: the same
ids again, in any order, do not scroll again, so a host re-rendering never undoes
the user's own scrolling. A new `document` counts as a new value. Ids the
document does not have do nothing, and so does a state outside the focused
container or hidden by a search, which are the user's view. With `chrome="none"`
the folds still open, but the box never scrolls: the picture already fits it.

### Simulation

The Simulation panel retains the existing dry-run previews, payload editor,
payload suggestions, and shared run controls. The suggestions (the one-tap "try"
fixes on a blocked route) are the same known inputs Machine Graph offers: the
host's `runtime.eventInputs` first, then every distinct payload a scenario sends,
from `machineEventInputs` in `/machine`. See
[Sending an event](MACHINE_GRAPH.md#sending-an-event). Reports include
expected/actual active states and Inspect failure; inspecting a stored report
does not rerun actions. Local history includes captured timestamps and bounded
comparisons only between actually retained contexts.

Composition remains `MachineTreeRoot`, `MachineTreeToolbar`, `MachineTreeCanvas`,
`MachineTreePanel`, `MachineTreeFooter` and `useMachineTree()`. The public controller
also exposes `mode`, `setMode`, `focusedRowId` and `focusContainer`.

## Legacy `/react` API

The following reference describes `MachineTreeView` exported from `/react`,
which is a different, older component. Its `value`, expanded-ID controls and
render hooks are not the polished `MachineTree` interface. Both remain supported.

`MachineTreeView` is a read-only hierarchy-first React presentation of a
`MachineDocument`. It is separate from the spatial `MachineGraphView`, not a mode,
editor, actor-lifecycle tree, interpreter or universal runtime adapter.

```tsx
import { useState } from "react";
import { MachineTreeView } from "@samhagman/fast-ux-kit/react";
import { machineTreeRowId, type MachineDocument } from "@samhagman/fast-ux-kit/machine";
import "@samhagman/fast-ux-kit/tokens.css";
import "@samhagman/fast-ux-kit/machine-tree.css";

function Hierarchy({ document }: { document: MachineDocument }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  return (
    <MachineTreeView
      value={document}
      label="Workflow hierarchy"
      selectedId={selectedId}
      onSelectionChange={setSelectedId}
      defaultExpandedIds={[machineTreeRowId("machine", document.rootId)]}
    />
  );
}
```

The root entry also exports the component and portable helpers. The aggregate
`styles.css` already includes the tree skin. The `/machine` entry stays React/DOM
free; no new dependency or runtime service is required.

## Structure is not execution

Machine roots contain states using only graph-local parent IDs. Outgoing
transitions appear under their source; their destinations are links, not
containment. Compound, parallel, initial, final, reference and note distinctions
remain visible. Initial markers are declarative, never inferred from ordering.
References reveal another machine root instead of recursively inlining it.

`activeStates` accepts `{ machineId, activeIds }` entries. **Active** means an
exact supplied state ID; **Active within** only means a contained descendant was
supplied. Neither selection nor a destination establishes execution. Multiple
branches may be active. Unknown IDs do not fabricate rows or activity. Supplied
IDs refer to the first accepted occurrence when invalid duplicate IDs exist.

Selection, expansion, search and reveal never execute guards, actions, timers or
events. Text is rendered inertly, not parsed as HTML or code. `renderLabel` and
`renderDetails` are trusted React hooks owned by the host, not imported data.
Do not install a competing row focus manager through these hooks.

## View-state ownership

- Selection: `selectedId`, `defaultSelectedId`, `onSelectionChange(id, row)`.
- Folding: `expandedIds`, `defaultExpandedIds`, `onExpandedChange(ids)`.
- Search: `query`, `defaultQuery`, `onQueryChange(query)`.
- Kind filters: `showTransitions` / `onShowTransitionsChange` and
  `showNotes` / `onShowNotesChange`. Omitting either controlled value uses its
  `defaultShowTransitions` or `defaultShowNotes` initial value. Refused filter
  proposals remain refused, including reveal requests.

Selection and expansion use **row IDs**, not raw state IDs. Use
`machineTreeRowId(kind, machineId, elementId)` or IDs returned by the projection.
The tuple encoding distinguishes machine, node and transition identities and
preserves invalid duplicate occurrences without overwriting them. Stable unique
document IDs remain the normal contract; duplicate occurrence indexes are not
durable identities across arbitrary malformed-document reordering.

Omitting a controlled prop uses local state. Controlled callbacks are proposals:
the host must return the accepted value. A refused selection does not silently
change it. Focus remains independent. Removed or hidden selections are described
instead of silently choosing an unrelated row. Initial folding expands all
branches unless `defaultExpandedIds` is supplied; an empty array collapses all.

Search is a case-insensitive literal substring search over topology metadata,
not an expression language or a search of runtime payloads/context. Matches retain
ancestor context. Search expansion does not overwrite saved folds; clearing the
query restores them. Note and transition filters exclude those kinds. Target
reveal requests a cleared query, required ancestor expansion and selection, then
focuses only when the target is visible. A controlled host can refuse any part;
the view does not bypass the refused filter or fabricate success.

## Keyboard and presentation

The hierarchy uses nested state surfaces with wrapping sibling groups. Outgoing
transition routes sit outside their source state border and include explicit
inline destination buttons. Missing destinations remain inert text; self-target
navigation is safe. Route controls keep non-overlapping 44px hit targets. The
machine root title remains visible while generic header, keyboard instructions,
idle counts and footer stay available to assistive technology without dominating
the canvas. Search results and truncation remain visible.

The tree uses one roving tab stop. Up/Down move visible rows; Home/End go to the
boundaries; Right expands or enters and Left folds or moves to the parent (logical
directions reverse in RTL). Enter/Space select, never dispatch. Typeahead moves
focus by label. Search Enter selects/focuses its first match; Escape clears search.
Inline destination and reference controls are separate native button stops.
Nested controls, composition and modified navigation retain their own ownership.
Owned keys prevent page jumps and focused rows scroll using nearest alignment.

Folding a focused descendant repairs focus to a visible ancestor without pulling
focus from an unrelated input. Focus, selection and activity have separate text
and styles. The details panel includes inert state/transition metadata and
explicit source, destination or reference actions; absent targets remain visible
but cannot navigate.

`showToolbar`, `showSearch`, `showInspector`, `defaultShowNotes`,
`defaultShowTransitions`, `className`, `style`, `dir` and `renderEmpty` support
compact composition. Search belongs to the toolbar, so hiding the toolbar also
hides its search input. The library skin uses logical properties, wrapping,
44px targets, focus indicators and reduced-motion styling. SSR is supported.

## Portable projection and limits

`buildMachineTree(document, options)` produces rows, roots, structure issues and
truncation. `projectMachineTree(model, options)` derives visible tree levels,
sibling positions, match/context flags and output truncation.
`machineTreeAncestors`, `findMachineTreeRow`, `resolveMachineTreeSource` and
`resolveMachineTreeTarget` support host navigation without React.

Default ingestion is 10,000 graph/node/transition records; `maxItems` caps at
50,000. Default containment depth is 64, configurable up to 256. Excess-depth or
invalid-parent states recover at their graph root with diagnostics; parent cycles
terminate rather than recursing. Transition rows can be one level deeper. The
visible output defaults to 1,000 rows; `maxVisibleRows` caps at 50,000. Diagnostics
cap at 200 including an omission notice. Supplied activity entries and IDs are
bounded separately at 50,000. Truncation is disclosed, not labeled complete.

These are typed inert-data limits, not a hostile-object sandbox. String lengths,
metadata arrays and executable Proxy objects are not globally memory/CPU bounded.
Normalize and authorize input upstream. The component does not certify activity
authenticity, causal ordering, service lifecycle, delay/history semantics or
compatibility with other runtimes.

## Examples and verification

`#machine-tree-view` and the component gallery use the public component with
original synthetic examples. The lab's explicit local simulation is a host
composition using the existing trusted pure runtime; the tree cannot dispatch it.

Core, React DOM, lab and packed-consumer tests cover projection, malformed data,
controlled proposals, focus/keyboard ownership, inert rendering, SSR and exports.
Exact browser-layout and full-check results belong to the candidate's evidence
record. DOM tests do not certify physical touch, native IME or assistive technology.
