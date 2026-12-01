# Component API

Import components from `@samhagman/fast-ux-kit/components` and load
`@samhagman/fast-ux-kit/styles.css` once. The catalog contains 103 canonical
families. `componentManifest` provides each family's name, category, description,
interaction owner and exported parts.

The catalog also lists 11 [primitives](#primitives) from the shared shadcn layer.
Each manifest entry gives its `layer` and the `importPath` to import it from.

Apply the application's global reset before the kit stylesheet. A Tailwind v4
application can import `tailwindcss/preflight.css` in its `base` layer. The
application also owns its page layout and font choices.

## Conventions

- Use `onClick` for button actions. `className` and ordinary React DOM props are
  available on the components that expose them.
- Input recipes accept `label`, optional `hint` and `error`, and explicit
  controlled or default values. `Field` and `TextArea` use `onValueChange`.
- `value` makes a component controlled. Echo accepted proposals back through that
  prop. `defaultValue` seeds local state.
- Base UI manages supported focus, overlay, selection and input primitives.
  Native controls own their browser interactions. Each element has one owner.
- Compound overlays require a named title and appropriate trigger. Use the
  exported trigger/content parts from the same family.

## Actions and fields

```tsx
import { Button, Field, Checkbox, Slider } from "@samhagman/fast-ux-kit/components";

<Button onClick={save}>Save</Button>;
<Field label="Name" value={name} onValueChange={setName} />;
<Checkbox label="Notify me" checked={notify} onCheckedChange={setNotify} />;
<Slider label="Volume" value={volume} onValueChange={setVolume} min={0} max={100} />;
```

### Loading buttons

`<Button loading>` shows that the button is working without changing its label, its
place or its width:

- It is disabled but keeps keyboard focus (Base UI's `disabled` with
  `focusableWhenDisabled`): clicks, Enter and Space do nothing, and focus stays on it.
  It carries `aria-busy="true"`, `aria-disabled="true"`, `data-disabled` and
  `data-loading`.
- It takes the theme's disabled look, with the progress pointer instead of the
  not-allowed one. Hovering and pressing change nothing. A theme that styles disabled
  buttons on `[data-disabled]` styles a loading one too; `[data-loading]` is there for
  a theme's own loading rules. The default theme draws disabled at 50% opacity; a
  loading `destructive` button is drawn at 75% instead, so Rail keeps 3:1 against its
  tinted ground.
- It draws Rail: a 1px hairline just under the label, in the button's text colour
  (`currentColor`), that draws in from the start edge, then lifts off at the end edge
  and draws again, every 2.4s (`--fux-button-rail-duration`). It sits 3px under the
  label (`--fux-button-rail-gap`: 1px at `xs`; 2px at `sm`, `icon-xs` and `icon-sm`;
  4px at `xl` and `icon-xl`), inside the button's padding. Icon-only sizes draw it
  under the icon. It is `aria-hidden`. Under `prefers-reduced-motion: reduce` it holds
  still under the first two thirds of the label. It follows the writing direction.
- A button that takes `loading`, `true` or `false`, wraps its content in one
  `data-slot="button-label"` box (an inline flex row with the button's own gap), so the
  label is never remounted when a load starts or ends. Without the prop, the markup is
  unchanged.
- With `asChild`, the child is the button: it gets the same attributes and blocks
  activation (a link does not navigate while loading; pass `nativeButton={false}` for a
  non-button child, as usual), and its own content moves into the label box so Rail can
  hang under it.

The kit does not announce anything, and it has no announcer part. Pair a loading
button with a polite live region on the page, and put the doing words and the done
words there, not in the button:

```tsx
<Button loading={sending} onClick={send}>
  Send answer
</Button>
<span role="status" className="sr-only">
  {sending ? "Sending…" : sent ? "Sent." : ""}
</span>
```

`ToggleButtonGroup` takes an array of pressed item values, like Base UI's toggle
group. Items share borders by default (`variant="outline"`, `spacing={0}`). A
hovered item takes the muted tint; a selected item keeps its selected look under
the pointer. With single selection, one highlight slides from the old item to the
new one, with the duration and easing of the `Tabs` indicator. With `multiple`
there is no sliding highlight: each selected item fades its own fill and colour in
and out over `--fux-motion-duration`. Under `prefers-reduced-motion: reduce` the
highlight moves and the fills change at once.

The sliding highlight is the group's `::before`. A single-selection group carries
`fux-sliding-group`, and `data-indicator` once the highlight is placed. Before
that, including in server-rendered HTML, the selected item shows its own fill. The
measured box is exposed as `--fux-indicator-x`, `--fux-indicator-y`,
`--fux-indicator-width`, `--fux-indicator-height` and `--fux-indicator-radius`.
`SegmentGroup` moves its highlight the same way, lined up exactly with the chosen
segment inside the group's padding, in both writing directions.

Inside a `Form`, a `required` `Field`, `TextArea` or `NumberField` that is empty on
submit stops the submit, shows an error under the control and takes focus. The
control is marked invalid and described by the error, so a screen reader reads it
with the label. The error is "Enter a machine name." for the label "Machine name"
("an" before a vowel sound; a first word in capitals keeps them), or
`requiredMessage` when given; an `error` passed in shows instead. `SearchField`
and `PasswordInput` take `requiredMessage` too. Typing a value clears the error.

```tsx
<Form onFormSubmit={start}>
  <Field label="Machine name" name="machine" required />
  <Field label="Key" name="key" required requiredMessage="Enter a key, like APPROVAL-1." />
  <Button type="submit">Start</Button>
</Form>
```

`NumberField` uses numeric values and `min`, `max` and `step`. `RadioGroup` uses a
single option ID. `CheckboxGroup` uses an array of option IDs. Options expose
`id`, `label` and optional `disabled`.

When each choice is a picture or a block of content rather than a line of text,
give `RadioGroup` `RadioCard` children instead of `options`. Each card is one
radio: the whole card is clickable, its content names it (or `aria-label` or
`aria-labelledby` does), and the chosen card takes the selection colour on its
border, with `data-checked` for a theme to restyle. Cards can sit in your own
layout, with headings between them, and still form one choice: one Tab stop, and
the arrow keys move the choice across every card, skipping disabled ones. The
group lays its children out as a grid with a gap; pass `className` for columns.

```tsx
<RadioGroup label="Machine to open" value={machine} onValueChange={setMachine}>
  <h3>Version 3</h3>
  <div className="cards">
    <RadioCard value="approval@3">
      <MachinePreview id="approval@3" />
      <span>approval@3</span>
    </RadioCard>
    <RadioCard value="refund@3">
      <MachinePreview id="refund@3" />
      <span>refund@3</span>
    </RadioCard>
  </div>
</RadioGroup>
```

## Collections and navigation

`Select` and `ComboBox` accept labeled options and report selected IDs through
`onValueChange`. `ListBox`, `GridList` and `Tree` use arrays of selected IDs.
`Tree` also accepts controlled expansion through `expandedIds` and
`onExpandedChange`.

A `Tree` or `NavigationTree` node can carry a `badge`, such as a count, drawn
like a tab badge. `badgePlacement` on the tree sets where badges sit: `"end"`
(the default) pins them to the row's inline-end edge, so a long label truncates
before it, and `"start"` puts them just before the label, after the disclosure,
guides and icon. A node's own `badgePlacement` overrides the tree's. The badge
text joins the row's accessible name, and a navigation link's, so a reader hears
"Inbox, 3". Give `badgeLabel` for a badge that is not plain text, such as a dot.

A node's `badgeTone` colours its badge: `"neutral"`, `"info"`, `"success"`,
`"warning"` or `"error"` (`BadgeTone`, the same as `Badge`'s `tone`), set as
`data-tone` on the `.fux-tree-badge`. It reads the theme tokens `Badge`'s tones
read (`--muted-foreground`, `--signal`, `--success`, `--warning`,
`--destructive`) through the same `--fux-badge-tone` and `--fux-badge-accent`:
the text takes the tone pulled toward the foreground and the fill a tint of it.
A toned badge keeps its tone on a selected row, where an untoned one turns the
signal colour. The tone is colour only, so the badge's text or `badgeLabel`
should say the status. Without `badgeTone` a badge has no `data-tone` and looks
as before, and only the five tones are styled, so a theme can key its own.

```tsx
<NavigationTree
  label="Mail"
  items={[
    { id: "inbox", label: "Inbox", href: "/inbox", badge: 3 },
    { id: "drafts", label: "Drafts", href: "/drafts", badge: <Dot />, badgeLabel: "unsaved" },
    { id: "failed", label: "Failed", href: "/failed", badge: "4 failed", badgeTone: "error" },
  ]}
/>
```

In a `NavigationTree` the selected row is the page you're on. Its row is
selected (`aria-selected="true"`) and its link carries `aria-current="page"`,
as a `NavigationMenu` item with `current: true` does, so a screen reader says
which link is the current page. Set the page with `value` (or `defaultValue`);
clicking a row moves it. A `multiple` tree marks no link, since only one page
can be current, and a row without a link has nothing to mark. `renderLabel`
receives `{ selected }` as its second argument for custom labels that need the
same.

```tsx
<NavigationTree
  label="Sections"
  items={[
    { id: "statechart", label: "Statechart style", href: "#statechart" },
    { id: "color", label: "Colour", href: "#color" },
  ]}
  value={["statechart"]}
/>
// <a href="#statechart" aria-current="page">Statechart style</a>
```

`JsonTreeView` draws any `value` as a read-only `Tree`, with the same selection
and expansion props. Each object or array row shows its size, such as "3 keys";
`showCounts={false}` renders no count at all, and the disclosure button names
the row by its key alone. `inlineSmallValues` (default `false`) draws a small
object or array on its parent's row as one leaf, such as
`on: { SUBMIT: "review" }`. A value is small when it has exactly one entry and
that entry is a primitive or is itself small, so `draft: { on: { SUBMIT:
"review" } }`, `tags: ["a"]` and `rows: [{ id: 1 }]` each take one row. Values
nested more than 3 levels deep (`JSON_INLINE_MAX_DEPTH`) or longer than 40
characters (`JSON_INLINE_MAX_LENGTH`) stay expandable, as does the root row.
An inline row is one treeitem named by its key and its text, and its parts keep
the `data-json-part` (`key`, `colon`, `bracket`) and `data-json-kind` hooks
inside a `data-json-part="inline"` wrapper. The rule itself is `inlineJson` in
the portable core.

`TagGroup` takes `tags`, an optional `onRemove(tag)` and an optional
`emptyState`. The owner removes the tag from `tags`. When it does, keyboard focus
moves to the remove button now in the removed tag's place (the next tag), else
the previous one, else the group itself (`tabIndex={-1}`), which shows the
`emptyState`. Focus that has already moved elsewhere is left alone, and a tag the
owner keeps keeps its focus.

`Table` takes `rows`, typed `columns` and an optional sort descriptor. A sortable
column supplies `allowsSorting` and a comparator. Selection uses stable row IDs.

`virtualized` keeps only the rows in view in the DOM, so a table of 10,000 rows
scrolls, sorts and selects as fast as a short one. The rest of the API is the
same: sorting, selection, `density`, the sticky header, `loading` and
`emptyState`.

```tsx
<Table
  label="Invoices"
  rows={invoices} // 10,000 of them
  columns={columns}
  maxHeight={480}
  multiple
  value={selected}
  onValueChange={setSelected}
  virtualized
/>
```

- The table needs a bounded height to scroll in: `maxHeight`, or a parent that
  bounds it. Without one, every row is in view and every row mounts.
- Every row takes one height: 40px, or 32px with `density="compact"`.
  `rowHeight` sets another, in pixels, for rows with taller content. Cell text
  stays on one line and is clipped with an ellipsis.
- Columns take a fixed layout, so they hold their widths as rows scroll past.
  A column's `width` sets it; columns without one share the rest equally.
- `overscan` (default 8) is how many rows stay mounted beyond each edge.
- Rows outside the view are stood in for by one empty, hidden row above and one
  below. The table carries `aria-rowcount` (the rows plus the header) and each
  row its `aria-rowindex`, so a screen reader announces "row 5,001 of 10,001".
  The scroll box carries `data-virtualized`.
- The keyboard reaches every row, mounted or not: the arrow keys, Home, End,
  type-ahead, Shift for a range and Ctrl or ⌘ A for all. Page Up and Page Down
  move by one view. The target scrolls into view below the sticky header and
  takes focus. The focused row stays mounted when the view scrolls away from
  it, so focus is never lost.
- Keep `rows`, and each sortable column's `compare` and `sortValue`, the same
  between renders (define them outside the component or memoize them). The sort
  runs again only when one of them, or the sort itself, changes.

Virtualizing uses `@tanstack/react-virtual`, which the kit already depends on.

`selectionColumn` adds a first column with a checkbox per row. Selection is the
table's own: `value` or `defaultValue` with `onValueChange`, controlled or not, and
`multiple` for more than one row.

```tsx
<Table
  label="Instances"
  rows={instances}
  columns={columns}
  multiple
  selectionColumn
  rowLabel={(row) => `${row.key}, ${row.machine}`}
  value={selected}
  onValueChange={setSelected}
/>
```

- A row's checkbox adds or removes that row, leaving the others, where a click on
  the row replaces the selection. With single selection, ticking a checked row
  clears it.
- With `multiple`, the header holds a "Select all rows" checkbox. It is checked
  when every row that can be picked is selected, shows a dash
  (`aria-checked="mixed"`) when only some are, and selects or clears them all in
  one `onValueChange`. Disabled rows (`isRowDisabled`) are skipped and keep their
  state.
- Each checkbox is named "Select " plus `rowLabel(row)`, which defaults to the
  row's `id`.
- Keyboard: rows stay the tab stops and Space ticks the focused row, so the row
  checkboxes are not tab stops of their own; Tab reaches the header checkbox like
  a sort button. Ctrl or ⌘ A still selects all.
- Touch: the whole cell, a full row high and 44px wide, takes the tap, and the
  row takes focus.
- It works with `virtualized`: select all covers rows that are not mounted, and
  the column has a fixed 44px width.
- The cells carry `fux-table-select` for theming. `Checkbox` shows the dash for
  `indeterminate` everywhere in the kit.

`onRowAction(id, row)` opens a row: a click anywhere on the row, or Enter on the
focused row, calls it with the row's `id` and the row itself. Use it for a list
whose rows lead somewhere, in place of a link or an "Open" button in every row.

```tsx
<Table
  label="Instances"
  rows={instances}
  columns={columns}
  onRowAction={(id) => navigate(`/instances/${id}`)}
/>
```

- The table becomes a grid with roving focus, as a selectable one is: one tab
  stop into the table, and the arrow keys, Home, End and type-ahead move between
  rows (Page Up and Page Down too when `virtualized`). Nothing in a row is an
  extra tab stop. Without selection the rows carry no `aria-selected`.
- A click on a control inside the row (a button, a link, an input, a label, the
  selection checkbox, or an element with a button, link, checkbox, switch or
  menu item role) stays the control's, and Enter on a focused control is the
  control's too.
- Disabled rows (`isRowDisabled`) do not act. Rows that act show a pointer.
- With selection, the action and selection split like React Aria's
  `selectionBehavior="toggle"` with `onRowAction`: Enter and a plain click act,
  Space and the checkboxes (`selectionColumn`) select, and a click does not
  change the selection. Without a checkbox column, Ctrl or ⌘ click adds or
  removes a row and Shift click selects a range, as before; Ctrl or ⌘ A still
  selects all. With single selection, the selection no longer follows focus: the
  arrows only move, and Space selects the focused row.
- Without `onRowAction` nothing changes: a click and Enter select.
- It works with `virtualized`: Enter acts on a row reached by End or Page Down,
  which is scrolled into view and focused first.

`Tabs` accepts items containing an ID, label and content. `Menu` accepts action
items and calls `onAction` with their IDs. `NavigationTree`, `NavigationMenu`,
`Breadcrumbs` and `Toc` provide their respective navigation structures.

`Steps` takes `label`, `items` and a step index `value`. By default (`variant="progress"`)
it is a navigation landmark: items before `value` are complete, the item at `value` is
current with `aria-current="step"`, and the rest are upcoming. `onValueChange` makes each
step a button, and `orientation="horizontal"` lays them in a row. Each item has an `id`,
a `title` (any React content) and an optional `description`, plus these optional fields:

- `status`: `"complete"`, `"current"`, `"upcoming"`, `"error"` or `"waiting"`. It
  overrides the state from `value`; `aria-current` and the filled connector follow it.
  `"waiting"` is a pending state, signal-coloured with a dashed marker. `error: true`
  still means `"error"`, and an explicit `status` wins over it.
- `icon`: replaces the marker's number, check or alert. The marker is decorative.
- `statusLabel`: replaces the screen-reader state read after the title ("completed",
  "current", "upcoming", "error" or "waiting").
- `meta`: a muted line under the description, such as who acted and when.
- `aside`: trailing content at the inline end of the row, such as a sequence number,
  in tabular numerals.
- `tone`: a status colour for the marker, `"neutral"`, `"info"`, `"success"`,
  `"warning"` or `"error"` (Badge's tones), set as `data-tone`. The border and symbol
  take the tone, the fill a tint of it; the item keeps its state and shape, so a log
  entry still running reads `"success"` and one that is stuck `"warning"` beside
  complete entries. Pair it with a `statusLabel` so the meaning isn't colour alone. A
  `data-tone` a theme styles itself keeps the theme's look.

`variant="log"` draws a read-only history of entries. It renders a `role="log"` region
named by `label` around the ordered list (ARIA doesn't allow `role="log"` on `<ol>`
itself), with no navigation landmark, buttons or `aria-current`. It ignores `value`,
`onValueChange` and `orientation`, and always lays out vertically. Each entry's state is
its `status`, defaulting to `"complete"`, and the line below an entry follows that
entry's state. A log is a polite live region, so screen readers announce entries
appended later; append new entries rather than re-creating the list.

```tsx
<Steps
  label="Document history"
  variant="log"
  items={[
    { id: "1", title: "Created in draft", meta: "ada · 14:01:48", aside: "#1" },
    { id: "2", title: "Asked the owner: Approve?", status: "waiting", aside: "#2" },
  ]}
/>
```

`TagsInput` stores strings. `TokenField` stores typed token objects with stable
IDs and labels, supports supplied suggestions and can use `createToken` for
application-approved new entries.

## Overlays

```tsx
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
  Button,
} from "@samhagman/fast-ux-kit/components";

<Dialog>
  <DialogTrigger render={<Button />}>Open details</DialogTrigger>
  <DialogContent>
    <DialogTitle>Document details</DialogTitle>
    <DialogDescription>Review the document's metadata.</DialogDescription>
  </DialogContent>
</Dialog>;
```

`Sheet`, `Drawer`, `Popover`, `HoverCard` and `Tooltip` expose their own matching
parts. `Sheet` and `Drawer` slide in from their side and back out, and their
backdrop fades. That motion ships in `styles.css`, so it needs no animation
plugin, and it is switched off under reduced motion. `TooltipProvider` supplies
tooltip timing. `ModalDialog` is a controlled recipe with `title`, `open`,
`onOpenChange`, children and an optional footer.

`FloatingPanel` provides movable and resizable content. `Tour` accepts named
steps with descriptions and optional target getters. `Toast` or `Toaster` mounts
the notification surface, while `toast` creates a notification.

## Alerts

`Alert` is a message that stays in the page until the reader deals with it,
unlike a toast, which times out. It says what happened and offers the next step.

```tsx
import {
  Alert,
  AlertTitle,
  AlertDescription,
  AlertActions,
  Button,
  Link,
} from "@samhagman/fast-ux-kit/components";
import { CircleAlertIcon } from "lucide-react";

<Alert variant="error" icon={<CircleAlertIcon />}>
  <AlertTitle>Sync stopped</AlertTitle>
  <AlertDescription>3 notes on this device have not reached the server.</AlertDescription>
  <AlertActions>
    <Button size="sm" variant="outline" onClick={retry}>
      Try again
    </Button>
    <Link href="/sync">See what is waiting</Link>
  </AlertActions>
</Alert>;
```

- `variant` is `info` (the default), `success`, `warning` or `error`. shadcn's
  `default` and `destructive` are aliases for `info` and `error`, and
  `data-variant` reports the resolved tone.
- `error` renders `role="alert"`, which interrupts; the others render
  `role="status"`, which waits its turn. Pass `role` to choose another. Mount
  the alert when the event happens, so assistive technology announces it.
- `icon` is an optional leading icon, hidden from assistive technology because
  the title carries the meaning. A bare `svg` as the first child also works.
- `size="page"` makes the alert a full-page refusal, such as "This link
  expired" or "This task is already closed". It keeps the same tones and roles.
  The title takes the theme's heading font at display size (`text-2xl`), the
  description takes body size (`text-base`), the padding is roomier, and no
  icon is shown, even when one is passed. `size` defaults to `"default"`.
- `AlertTitle` renders a `div`. Pass `asChild` to render a real heading
  instead, at the level the page needs:

  ```tsx
  <Alert size="page" variant="error">
    <AlertTitle asChild>
      <h1>This link expired</h1>
    </AlertTitle>
    <AlertDescription>Invitation links last 7 days. This one was sent on 3 March.</AlertDescription>
    <AlertActions>
      <Link href="/invitations/new">Ask for a new link</Link>
    </AlertActions>
  </Alert>
  ```

- `AlertActions` holds the next step: links, buttons or both, in reading order.
- Any other child goes straight into the alert: a `Field` showing a secret, a
  `CommandLine`, a line of text. It sits in the content column with the title,
  description and actions, in source order, and takes the space before it that
  `AlertActions` takes. Only the `icon` (or a bare `svg`) uses the icon column,
  so there is no need to wrap such content in `AlertDescription`:

  ```tsx
  <Alert variant="warning" icon={<TriangleAlertIcon />}>
    <AlertTitle>Save the signing secret now</AlertTitle>
    <AlertDescription>It is shown this once. Put it in your secret store.</AlertDescription>
    <Field
      label="Signing secret"
      readOnly
      value={secret}
      endAddon={<Clipboard value={secret} label="Copy secret" iconOnly />}
    />
    <CommandLine label="Set the secret" command={`export SIGNING_SECRET=${secret}`} />
    <AlertActions>
      <Button size="sm" onClick={done}>
        I have saved it
      </Button>
    </AlertActions>
  </Alert>
  ```

- Every color mixes theme tokens: the tone reads `--signal`, `--success`,
  `--warning` or `--destructive` through `--fux-alert-tone`, over `--card`,
  `--border`, `--card-foreground` and `--muted-foreground`. Restyle all alerts
  through those tokens, or one alert through `className`, for example
  `[--fux-alert-tone:var(--chart-3)]`. Sides are logical, so alerts mirror in
  right-to-left text.

## Layout

`Stack`, `Row`, `Grid` and `Split` place their children on one spacing scale.
`gap` takes the same step names in all four:

| `gap`   | `none` | `2xs` | `xs` | `sm` | `sm-md` | `md` | `lg` | `xl` | `2xl` |
| ------- | ------ | ----- | ---- | ---- | ------- | ---- | ---- | ---- | ----- |
| Size px | 0      | 2     | 4    | 8    | 12      | 16   | 24   | 32   | 48    |

`sm-md` is the step between `sm` and `md`. A Stack's gap defaults to `md` and a
Row's to `sm`; Grid and Split default to `md`. Each step sets
`--fux-layout-gap` on the layout, which a rule can read.

```tsx
import { Grid, Panel, Row, Split, Stack } from "@samhagman/fast-ux-kit/components";

<Split side="12rem" stackBelow="36rem" gap="lg">
  <Split.Side as="nav" aria-label="Guide sections">
    <Stack as="ul" gap="xs">
      <li>
        <a href="/guide/install">Install</a>
      </li>
    </Stack>
  </Split.Side>
  <Split.Main>
    <Grid min="20rem" gap="sm-md" align="start">
      <Panel padding="sm">Draft</Panel>
      <Panel padding="sm">Review</Panel>
    </Grid>
  </Split.Main>
</Split>;
```

- `as` renders a layout as `section`, `article`, `nav`, `aside`, `header`,
  `footer`, `main`, `form`, `fieldset`, `figure`, `ul`, `ol` or `li` instead of
  a `div`. Stack, Row, Grid, Split and Split's parts take it. A `ul` or `ol`
  loses its bullets and indent, since the gap spaces it, and gets
  `role="list"`, which WebKit otherwise drops from a list without bullets.
- `Grid` lays out equal columns, as many of at least `min` (default `16rem`)
  as its own width holds, and one column when it is narrower than `min`. It
  follows its own width, not the viewport's, so the same grid reflows inside a
  narrow sidebar. Fewer items than would fill a row widen to share it; a short
  last row keeps the column width. `align` is `start`,
  `center`, `end` or `stretch` (the default), for items of different heights.
- `Split` places a side column, `side` wide (default `16rem`), beside a main
  column that takes the rest. When the split itself is narrower than
  `stackBelow` (default `40rem`), the two stack, each the full width. Source
  order places the side: `Split.Side` first puts it on the inline start (the
  left in left-to-right text, the right in right-to-left), and after
  `Split.Main` on the inline end. Stacked, the parts keep that order, so
  reading order and visual order always agree. `side` and `stackBelow` take any
  CSS length, or a number of pixels. `Splitter` is the resizable counterpart,
  and [`AppShell`](#appshell) is the frame whose sidebar becomes a drawer.
- `Panel` takes `padding`: `sm` (12px), `md` (20px, the default), `lg` (28px)
  or `none`. With `none` the content meets the frame, `Panel.Header` and
  `Panel.Footer` span it edge to edge with a 12px inset that lines up with a
  table's cells, and a `Table` placed directly inside drops its own border and
  takes the panel's corners. `edge="top"` draws only a rule along the top, with
  no fill, shadow or inline padding. `tone="quiet"` is a muted surface with a
  hairline border and no shadow. `Panel.Header` takes `tone="band"`, which
  fills it, and `wrap`, which lets the title and actions wrap onto lines of
  their own.

### AppShell

`AppShell` is an application frame: a sidebar beside a header over the content.
It is an opt-in layout for applications; nothing else in the kit renders inside
one by default.

```tsx
import { AppShell, Button, NavigationTree } from "@samhagman/fast-ux-kit/components";

<div style={{ blockSize: "100dvh" }}>
  <AppShell sidebarWidth="15rem" collapseBelow="48rem" navLabel="Navigation">
    <AppShell.Sidebar aria-label="Workspace">
      <NavigationTree label="Main" items={sections} />
    </AppShell.Sidebar>
    <AppShell.Header>
      <span>Notes</span>
      <Button size="sm">New note</Button>
    </AppShell.Header>
    <AppShell.Main>
      <Notes />
    </AppShell.Main>
  </AppShell>
</div>;
```

- The shell fills its parent's height (`block-size: 100%`), so give the parent
  one: the viewport for a page, or a fixed box for a mock-up. The sidebar and
  the main area each scroll on their own; the header stays put.
- `sidebarWidth` (default `15rem`) and `collapseBelow` (default `48rem`) take
  any CSS length, or a number of pixels. They set `--fux-app-shell-sidebar` and
  `--fux-app-shell-collapse-below` on the shell.
- When the shell itself is narrower than `collapseBelow`, it collapses: the
  sidebar leaves the page, and a menu button appears at the inline start of the
  header. The button opens the sidebar in a `Drawer` from the inline start (the
  left, or the right in right-to-left text). Like `Grid` and `Split`, the shell
  follows its own width, not the viewport's, so it also collapses inside a
  narrow column. `data-collapsed` on the shell reports `"true"` or `"false"`
  once it has measured itself.
- The drawer closes on Escape, on its close button, on a press outside it, and
  when a link (`a[href]`) inside it is followed. Focus returns to the menu
  button. Widening the shell past `collapseBelow` closes it too.
- `navLabel` (default "Navigation") names the drawer, `menuLabel` ("Open
  navigation") the menu button and `closeLabel` ("Close navigation") the
  drawer's close button. `open`, `defaultOpen` and `onOpenChange` control the
  drawer; `open` has no effect while the shell is wide.
- `AppShell.Sidebar` renders an `aside`, `AppShell.Header` a `header` and
  `AppShell.Main` a `main`. `as` on the sidebar and the main area renders
  another element: a mock-up inside a page passes `as="div"` to
  `AppShell.Main`, so the page keeps one `main` landmark. Give the sidebar an
  `aria-label`, and put a `nav` inside it.
- The sidebar's content is mounted in one place at a time: in the page when
  wide, in the drawer when collapsed and open. Local state inside it does not
  survive the move, so keep what must last (the current workspace, expanded
  sections) in the application.
- Server markup is the wide layout, including the menu button. The stylesheet
  hides the sidebar or the button from the shell's width alone (a container
  query unit, `cqi`), so a narrow page is right before any script runs and
  hydration changes nothing.
- A theme styles `.fux-app-shell`, `.fux-app-shell-sidebar` (with
  `[data-drawer]` inside the drawer), `.fux-app-shell-header`,
  `.fux-app-shell-main`, `.fux-app-shell-menu` and `.fux-app-shell-drawer`.
  The rules between the parts use `--border`; the ground is `--background`.

## Text styles

`Heading`, `Text`, `Eyebrow` and `DescriptionList` style text from theme tokens,
so a page needs no hand-written type classes.

```tsx
import { DescriptionList, Eyebrow, Heading, Text } from "@samhagman/fast-ux-kit/components";

<header>
  <Eyebrow>Workspace settings</Eyebrow>
  <Heading level={1}>Members</Heading>
  <Text tone="muted" size="sm">
    People who can open and edit this workspace.
  </Text>
  <DescriptionList
    layout="inline"
    items={[
      { term: "Owner", detail: "Rania Haddad" },
      { term: "Members", detail: "12" },
    ]}
  />
</header>;
```

- `Heading` takes a required `level` (1 to 6), which is the element, `h1` to
  `h6`. `size` is how large it looks, independent of the level: `display`,
  `title`, `section` or `subsection`, so an `h3` can look like a page title.
  Without `size`, `h1` is a title, `h2` a section and `h3` to `h6` a subsection.
  `data-size` reports the size. `display` scales with the width of its
  container (the viewport when no ancestor is a size container), from the title
  size at its narrowest to the display size.
- `Text` is body text. `as` is `p` (the default) or `span`. `size` is `sm`, `md`
  or `lg`. A paragraph defaults to `md`; a span keeps the size of the line it
  sits in unless it is given one. `tone` is `default` (the surrounding colour), `muted`,
  or a status tone: `info`, `success`, `warning` or `error`.
- `Eyebrow` is a small uppercase kicker or label line above a heading, in the
  theme's mono font. It takes the same `as` and `tone` props, with `muted` as the
  default tone. The capitals are a style, so the text is read as written, and in
  Arabic, Persian and Urdu the letter spacing is dropped so letters stay joined.
- `DescriptionList` renders a real `dl`. Each item is a `div` holding one `dt`
  (the `term`) and one `dd` (the `detail`); both take any React node, and `id`
  gives an item a stable key. `layout="stacked"` (the default) puts each detail
  under its term. `layout="inline"` puts it beside its term while the list has
  room, and under it when the list is narrow. Every term takes the same width,
  `--fux-dl-term` (8rem), so the details line up. The detail moves under its
  term when it would be narrower than `--fux-dl-detail` (10rem).
- Margins are the application's: the families set none, so apply the global
  reset (see above) and space them with `Stack` or your own layout.
- Restyle them through tokens. Sizes and weights are `--fux-heading-display`,
  `--fux-heading-title`, `--fux-heading-section`, `--fux-heading-subsection`,
  `--fux-heading-weight`, `--fux-heading-leading`, `--fux-heading-tracking`,
  `--fux-body-sm`, `--fux-body-md`, `--fux-body-lg`, `--fux-eyebrow-size` and
  `--fux-eyebrow-tracking`, with `--fux-line-height`, `--fux-label-size` and
  `--fux-label-weight`. Headings use `--font-heading` when the theme defines it,
  and `--font-sans` otherwise; eyebrows use `--font-mono`. Colours are
  `--muted-foreground`, and for the status tones `--signal`, `--success`,
  `--warning` and `--destructive`, each mixed toward `--foreground` (as Alert's
  accent is) so it stays readable. Sides are logical, so the families mirror in
  right-to-left text.

## Dates and colors

Date and time components retain `@internationalized/date` values. Use
`CalendarDate`, `CalendarDateTime`, `ZonedDateTime` or `Time` as appropriate.
`Calendar` and `RangeCalendar` support date bounds, unavailable dates, controlled
focus and visible duration. The range value contains `start` and `end`.

`DateField` and `TimeField` provide labeled numeric segments. Date pickers combine
those segments with a calendar popover. A range commits after both endpoints are
chosen. Closing a picker abandons an unfinished calendar selection.

```tsx
import { CalendarDate } from "@internationalized/date";
import { DatePicker, ColorPicker } from "@samhagman/fast-ux-kit/components";

<DatePicker label="Due date" defaultValue={new CalendarDate(2028, 2, 12)} />;
<ColorPicker label="Accent" defaultValue="#336699" />;
```

The seven color families share the portable `ColorValue` API. `parseColor`
accepts CSS color text. Values expose `getChannelValue`, `withChannelValue`,
`toFormat` and `toString`. Channel edits are immutable. `ColorPicker` coordinates
the area, sliders, field, swatch and optional named presets.

## Media, files and utility controls

File inputs and drop zones validate accepted types, counts and sizes and return
browser `File` objects through `onFilesChange`. The application owns upload and
storage. `FileUpload` adds a local selected-file list.

`ImageCropper` controls crop, zoom and rotation and can export a selected image.
`SignaturePad` supports pointer drawing and typed entry, with controlled value,
clear, undo and export. Browser canvas operations remain client-side.

`Carousel` takes a `label` and its slides as children. The arrows, the dots and
the arrow, Home and End keys on the focused viewport move between slides. The dots
stay still while one pill glides over them with the scroll and lands on the
current dot when the scroll settles; with reduced motion it moves straight to
the dot once the slide settles. The current slide, its dot's `aria-current` and
the count change when the scroll comes to rest, not on the way past a slide.
`showCount={false}` hides the "2 / 3" count, and a visually hidden live region
still announces "Slide 2 of 3".

`Pagination` uses `count`, `pageSize`, `page` and `onPageChange`. With many pages,
each "…" gap is a button that opens a field for typing the exact page; in `compact`
mode the "Page 2 of 12" readout does the same. `jumpLabel` and `goLabel` name that
field and its button. `Timer` supports
start, pause and reset. `DownloadTrigger` provides a validated download link.
`QrCode` renders an encoded SVG.

`Clipboard` handles explicit copying: `value`, a visible `label` (or `iconOnly`, where
`label` names the button) and `copiedLabel`. When several buttons share one label, such as
a row of "Copy SVG" buttons, `accessibleLabel` names each one apart; start it with the
visible label so speech input still finds the button. When the browser refuses the
copy, the status says `failedLabel` (default "Copy failed"), `onError` gets the error,
and `fallback`, a function returning the element that shows the value, has that
element's text selected so the reader can copy it by hand, as `CommandLine` does.

## Code

`CommandLine` shows one shell command in a monospace box with a Copy button at
its inline end. `label` names the box. `prompt` draws a decorative prompt (`true`
for `$`, or your own text) that is left out of the copy, out of a selection made
by hand, and out of what assistive technology reads. A long command scrolls sideways inside the box under a thin
scrollbar, and the button stays in view. The command always reads left to right;
the box itself follows the page direction. After a copy the button shows
`copiedLabel` for `resetDelay` milliseconds and a status region announces it. If
the browser refuses, `failedLabel` is announced and the command is selected for a
manual copy.

```tsx
import { CodeBlock, CommandLine } from "@samhagman/fast-ux-kit/components";

<CommandLine label="Install command" command="npm install @example/notes" prompt />;
<CodeBlock code={source} language="ts" filename="src/count.ts" copyable />;
```

`CodeBlock` takes `copyable` to add a Copy action to its header bar. It copies the
listing as written, without line numbers, and announces the result the same way.
`copyLabel`, `copiedLabel` and `failedLabel` name it in both components. The
action renders disabled in server markup and becomes active after hydration.

## Terminal transcripts

`Terminal` takes a transcript as text. A line that starts with the prompt and a
space (`$ ` by default, or `prompt`) is something the reader types; every other
line is output. That string form renders exactly as it always has.

Long lines wrap with a hanging indent. A theme that sets the transcript to scroll
sideways instead (`white-space: pre` and `overflow-x: auto` on `.fux-terminal-pre`)
keeps it reachable: while it overflows, the transcript is a tab stop, a region
named by `title` (or "Terminal"), so the arrow keys scroll it. One that fits adds
nothing to the tab order, and server markup is the fitting case.

To style text inside a line, pass one entry per line instead. A line is a string
or a list of segments, `{ text, tone, decorative }`:

```tsx
import { Terminal, type TerminalLine } from "@samhagman/fast-ux-kit/components";

const lines: TerminalLine[] = [
  [{ text: "▍", tone: "accent", decorative: true }, { text: "$ fieldbook sync" }],
  [{ text: "✓ ", tone: "success" }, { text: "42 notes", tone: "bold" }, { text: " synced" }],
  [
    { text: "view: ", tone: "dim" },
    { text: "https://notes.test/sync", tone: "link" },
  ],
];

<Terminal title="zsh">{lines}</Terminal>;
```

`tone` is one of a fixed set, or a weight with a colour (`["bold", "success"]`):
`dim`, `bold`, `accent`, `success`, `warning`, `danger`, `info` and `link`. Tones
name a role, never a colour, and unknown tones are ignored. Colour is never the
only signal, so keep the words or a mark that says what a line means (`✓`,
`error:`). Segments are text, never markup.

A `decorative` segment, such as a marker or a bar, is drawn but is not part of the
text. Screen readers skip it, as they skip the prompt, and a copy leaves both out.
Decorative segments at the start of a line come before the prompt, so a marked
line can still be a typed one.

`ansi` reads ANSI SGR codes in plain-text lines onto the same tones: bold (1), dim
(2), normal (22), reset (0), the 16 foreground colours and the first 16 of the 256
colours. Black and grey read as `dim`, red as `danger`, green as `success`, yellow
as `warning`, blue as `info`, magenta as `accent`, cyan as `link`, and white as
the plain ink. Backgrounds, other styles, other escape sequences (cursor moves,
titles, links) and control characters are dropped, and a malformed sequence is
dropped up to the character that broke it. Without `ansi`, escape codes stay
literal text, as before.

```tsx
<Terminal ansi>{"$ fieldbook check\n\u001b[32m✓\u001b[0m 42 notes are valid"}</Terminal>
```

The same model is available without React from `@samhagman/fast-ux-kit/core`:
`parseAnsi`, `terminalRows` and `terminalCopyText`, which returns what a reader
copies, with no codes, prompts or decorative segments.

A terminal follows the page's ground. `ground="dark"` or `ground="light"` paints
its own. Each tone reads a token from the set for its ground, defined on `:root`
in the editorial stylesheet, and each default keeps at least 4.5:1 contrast on
its ground. Override them on `:root` or any ancestor to retheme:

| Tone      | Light ground token             | Dark ground token             |
| --------- | ------------------------------ | ----------------------------- |
| `dim`     | `--fux-terminal-light-dim`     | `--fux-terminal-dark-dim`     |
| `success` | `--fux-terminal-light-success` | `--fux-terminal-dark-success` |
| `warning` | `--fux-terminal-light-warning` | `--fux-terminal-dark-warning` |
| `danger`  | `--fux-terminal-light-danger`  | `--fux-terminal-dark-danger`  |
| `info`    | `--fux-terminal-light-info`    | `--fux-terminal-dark-info`    |
| `link`    | `--fux-terminal-light-link`    | `--fux-terminal-dark-link`    |
| `accent`  | `--fux-terminal-light-accent`  | `--fux-terminal-dark-accent`  |

`accent` is the prompt's colour and `bold` uses the ink, so on the page's ground
they follow `--fux-ed-accent` and `--fux-ed-ink`. An own ground also sets
`--fux-terminal-{light,dark}-ground`, `-ink`, `-output` (the output text) and
`-rule`. The dark set applies inside the app theme's `.dark` and on
`ground="dark"`.

## Frames, boundaries and theme scopes

`Frame` frames a page or app mock-up. `chrome="browser"` (the default) draws a
browser's top bar: three dots and an address field that shows `url` as plain
text, always left to right. `chrome="none"` draws only the framed surface. The
bar is decoration, hidden from assistive technology, and the content keeps its
own headings, fields and buttons. `label` names the mock-up, which makes the
frame a labelled group. The bar is its own size container: in a frame narrower
than 16rem the dots give their room to the address.

```tsx
import { Frame, ThemeScope } from "@samhagman/fast-ux-kit/components";

<Frame url="example.test/t/7Hq2" label="Task page, in a browser">
  <TaskPage />
</Frame>;
```

### Kit boundary

An article (`.fux-article`) and rich content (`.fast-ux-rich`) style the plain
elements inside them: links, headings, paragraphs, lists, tables and `pre`.
Those base styles reach custom markup placed inside, such as a mock-up with its
own link-styled button. Put `data-kit-boundary` on the custom markup's root: that
element and everything inside it keep their own styles. Kit components inside a
boundary still draw as usual, since they style themselves by class. The
exclusion adds no specificity, so overrides written for the base styles still
win. A boundary is final: an article nested inside one gets no article base
styles either.

```tsx
<Frame chrome="none" label="Chat message">
  <div data-kit-boundary="">
    <ChatMessageMock />
  </div>
</Frame>
```

### ThemeScope

`ThemeScope` sets a sub-theme on a subtree from a small set of inputs and maps
each onto every kit token it stands for: the app tokens (`--foreground`,
`--primary`, `--input` …), the `--fux-*` roles and the editorial `--fux-ed-*`
tokens, including those the kit derives at `:root`. Omitted inputs keep the
surrounding theme. Props, `className` and `style` go to the scope's box.

```tsx
<ThemeScope
  tokens={{
    fg: "#1f2a26",
    bg: "#fbf8f0",
    accent: "var(--brand-mark)",
    primary: "#24493c",
    onPrimary: "#fbf8f0",
    field: "#7b8a84",
    radius: "2px",
    fontBody: "Georgia, serif",
    fontHead: '"Iowan Old Style", serif',
    selection: "#b8572a",
  }}
>
  <TaskPage />
</ThemeScope>
```

| Input         | Sets                                                                          | When omitted           |
| ------------- | ----------------------------------------------------------------------------- | ---------------------- |
| `fg`          | Text, on every surface                                                        | Surrounding theme      |
| `bg`          | The ground: page, cards, popovers, fields; painted on the scope               | Surrounding theme      |
| `muted`       | Secondary text                                                                | `fg` 68% into `bg`     |
| `accent`      | The signal colour: links, highlights, the focus ring, editorial markers       | Surrounding theme      |
| `primary`     | The primary action's fill                                                     | Surrounding theme      |
| `onPrimary`   | Text on `primary`                                                             | `bg`                   |
| `field`       | Field and control borders                                                     | `fg` mixed into `bg`   |
| `radius`      | The one corner; smaller and larger steps scale from it                        | Surrounding theme      |
| `fontBody`    | The body face, set on the scope                                               | Surrounding theme      |
| `fontHead`    | The heading face of dialogs, sheets, alerts and empty states                  | `fontBody`             |
| `selection`   | Selected choices: checked radios and checkboxes, on switches, pressed toggles | `primary` and `accent` |
| `onSelection` | The mark on `selection`: a radio's dot, a checkbox's tick                     | `bg`                   |

A new `fg` or `bg` re-derives the neutrals (muted fills, hover grounds, borders,
hairlines and tracks) by mixing the two. Any value may be a `var()`, including
one that names the token it feeds, like `fg: "var(--foreground)"`: the inputs
are set on an outer element (`display: contents`) under private `--fux-scope-*`
names and mapped on the inner one, so a token never refers to itself. A value
that is not one CSS value (it holds `;`, braces or a control character) is
ignored. Overlays render in the page's portal, outside the scope.

The selection colour is also a token of its own. `--selection` is unset by
default, so checked marks keep `--primary` and pressed toggles keep `--signal`.
Set `--selection`, `--selection-foreground` and `--selection-muted` (the pressed
toggle's tint) yourself, or pass `selection` to a `ThemeScope`.

## Complete catalog

| Category      | Families                                                                                                                                  |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Actions       | `Button`, `IconButton`, `ToggleButton`, `ToggleButtonGroup`, `Toolbar`, `Clipboard`                                                       |
| Navigation    | `Link`, `NavigationTree`, `Menu`, `Tabs`, `Breadcrumbs`, `NavigationMenu`, `Steps`, `Toc`, `Pagination`                                   |
| Inputs        | `Field`, `TextArea`, `SearchField`, `NumberField`, `TokenField`, `Form`, `Editable`, `Fieldset`, `PasswordInput`, `PinInput`, `TagsInput` |
| Selection     | `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Switch`, `Slider`, `AngleSlider`, `RatingGroup`, `SegmentGroup`                               |
| Collections   | `Select`, `ComboBox`, `ListBox`, `GridList`, `Table`, `Tree`, `TagGroup`, `JsonTreeView`                                                  |
| Disclosure    | `Disclosure`, `DisclosureGroup`                                                                                                           |
| Overlays      | `Dialog`, `ModalDialog`, `Popover`, `Tooltip`, `Sheet`, `Drawer`, `FloatingPanel`, `HoverCard`, `Tour`                                    |
| Date and time | `Calendar`, `RangeCalendar`, `DateField`, `DatePicker`, `DateRangePicker`, `TimeField`                                                    |
| Color         | `ColorArea`, `ColorField`, `ColorPicker`, `ColorSlider`, `ColorSwatch`, `ColorSwatchPicker`, `ColorWheel`                                 |
| Feedback      | `ProgressBar`, `Meter`, `Timer`, `Toast`, `Alert`                                                                                         |
| Files         | `DropZone`, `FileTrigger`, `DownloadTrigger`, `FileUpload`                                                                                |
| Layout        | `Separator`, `Stack`, `Row`, `Grid`, `Split`, `Panel`, `AppShell`, `ScrollArea`, `Splitter`, `ThemeScope`                                 |
| Display       | `Avatar`, `Carousel`, `Marquee`, `KeyChord`, `Frame`                                                                                      |
| Media         | `ImageCropper`, `QrCode`, `SignaturePad`                                                                                                  |
| Code          | `CodeBlock`, `Terminal`, `CommandLine`, `FileTree`                                                                                        |
| Data display  | `Sparkline`, `BarList`, `DescriptionList`                                                                                                 |
| Typography    | `Heading`, `Text`, `Eyebrow`                                                                                                              |

The Studio's `#/components` page contains an executable example for every
family. The exported TypeScript declarations define the complete prop and event
contracts. [Coverage and verification](COMPONENT_COVERAGE.md).

## Primitives

The families are built on a shared shadcn layer. Each file in that layer is its
own entry, `@samhagman/fast-ux-kit/components/ui/<file>`, and the stylesheet that
styles the families styles it too. The catalog lists the primitives no family
covers, so a gallery or a tool can find them without reading the source.

```tsx
import { Badge } from "@samhagman/fast-ux-kit/components/ui/badge";
import { Kbd, KbdGroup } from "@samhagman/fast-ux-kit/components/ui/kbd";

<Badge variant="secondary">Draft</Badge>;
<KbdGroup>
  <Kbd>⌘</Kbd>
  <Kbd>K</Kbd>
</KbdGroup>;
```

Primitives sit in the same categories as the families. In `componentManifest`
they have `layer: "primitive"` and an `importPath` naming their module. Families
have `layer: "family"` and the `importPath` `@samhagman/fast-ux-kit/components`.
In `catalog.json` itself, only primitives carry the two fields. An entry without
them is a family.

```tsx
import { componentManifest } from "@samhagman/fast-ux-kit/components";

for (const entry of componentManifest) {
  const module = await import(entry.importPath);
  const Component = module[entry.exportName];
}
```

| Primitive      | Category   | Import path                                          |
| -------------- | ---------- | ---------------------------------------------------- |
| `Badge`        | Display    | `@samhagman/fast-ux-kit/components/ui/badge`         |
| `Kbd`          | Display    | `@samhagman/fast-ux-kit/components/ui/kbd`           |
| `Item`         | Display    | `@samhagman/fast-ux-kit/components/ui/item`          |
| `Skeleton`     | Feedback   | `@samhagman/fast-ux-kit/components/ui/skeleton`      |
| `Empty`        | Feedback   | `@samhagman/fast-ux-kit/components/ui/empty`         |
| `ButtonGroup`  | Actions    | `@samhagman/fast-ux-kit/components/ui/button-group`  |
| `Label`        | Inputs     | `@samhagman/fast-ux-kit/components/ui/label`         |
| `InputGroup`   | Inputs     | `@samhagman/fast-ux-kit/components/ui/input-group`   |
| `DropdownMenu` | Navigation | `@samhagman/fast-ux-kit/components/ui/dropdown-menu` |
| `ContextMenu`  | Navigation | `@samhagman/fast-ux-kit/components/ui/context-menu`  |
| `Command`      | Navigation | `@samhagman/fast-ux-kit/components/ui/command`       |

A `Badge` with a `tone` and an `icon` is a status tag. `tone` is `"neutral"`,
`"info"`, `"success"`, `"warning"` or `"error"` (`BadgeTone`, Alert's tones plus
`neutral`), set as `data-tone`. It colours the border and the icon from the
theme's tokens (`--muted-foreground`, `--signal`, `--success`, `--warning`,
`--destructive`), pulled toward the foreground so they stay readable, and leaves
the text and fill to the `variant`; with `outline` it reads as a tag. `icon`
goes before the text in an `aria-hidden` `data-slot="badge-icon"` span, the size
of a badge's svg; the text says the status. With `asChild` the icon goes first
inside the child element. Without either prop a badge looks as before. The
styles key on the `data-tone` attribute, and a `data-tone` you pass yourself
wins over `tone`, so a theme can add tones of its own:
`[data-slot="badge"][data-tone="paused"]` matches none of the kit's.

```tsx
<Badge variant="outline" tone="success" icon={<CircleCheckIcon />}>
  Passing
</Badge>
```

`Command` matches fuzzily and shows the best match first. The letters typed must
appear in order in an item's text, its `value` or its `keywords`; words typed apart
may match in different ones, so "sdt" finds "Switch to dark theme". Letters that
sit together, start a word or come early score higher. Items rank within their
group, groups rank by their best item, and the first item is highlighted; the
arrow keys follow that order. The scoring is
[fuzzysort](https://github.com/farzher/fuzzysort). `filter(value, search,
keywords)` replaces it: return 0 to hide an item, and a higher number to rank it
higher. `shouldFilter={false}` turns both off, for a list you filter yourself.

While a query narrows a `Command`, a `CommandGroup` with no matching item hides,
heading and all, and a `CommandSeparator` shows only between two groups that
still show. `alwaysRender` keeps a separator, and a `forceMount` item keeps its
group. The ranked order is shown with CSS `order`, so `CommandList` is a flex
column. While a query ranks the list, its other children (`CommandEmpty`, a note)
stay above the groups and items.

`Menu` covers a plain list of actions; `DropdownMenu` adds checkbox and radio
items, submenus and your own trigger. For a labeled input with an icon or a unit,
`Field`'s `startAddon` and `endAddon` are enough; `InputGroup` is for addons on a
text area, above or below the control, or around a control you label yourself.
`ItemGroup` has the list role, so give each `Item` in it `role="listitem"`.

The other files in the layer back a family, and the family is the one to use:
`alert` (`Alert`), `breadcrumb` (`Breadcrumbs`), `button` (`Button`), `calendar` (`Calendar`),
`checkbox` (`Checkbox`), `dialog` (`Dialog`), `drawer` (`Drawer`), `field` and
`input` (`Field`, `Fieldset`), `hover-card` (`HoverCard`), `popover` (`Popover`),
`progress` (`ProgressBar`), `resizable` (`Splitter`), `scroll-area`
(`ScrollArea`), `select` (`Select`), `separator` (`Separator`), `sheet`
(`Sheet`), `sonner` (`Toast`), `switch` (`Switch`), `tabs` (`Tabs`), `textarea`
(`TextArea`), `toggle` (`ToggleButton`), `toggle-group` (`ToggleButtonGroup`)
and `tooltip` (`Tooltip`). `compat` holds the layer's internal helpers.
