import { dom } from "./components-dom.js";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Table, type TableColumn } from "../src/components/index.js";

interface Instance {
  id: string;
  machine: string;
  state: string;
}
const instances: Instance[] = [
  { id: "APPROVAL-1", machine: "approval@3", state: "waiting" },
  { id: "APPROVAL-2", machine: "approval@3", state: "running" },
  { id: "APPROVAL-3", machine: "approval@3", state: "done" },
  { id: "INTAKE-1", machine: "intake@1", state: "stuck" },
];
const columns: TableColumn<Instance>[] = [
  { id: "id", label: "Key", isRowHeader: true, render: (row) => row.id },
  { id: "machine", label: "Machine", render: (row) => row.machine },
  { id: "state", label: "State", render: (row) => row.state },
];
const many: Instance[] = Array.from({ length: 10_000 }, (_, index) => ({
  id: `RUN-${index + 1}`,
  machine: "review@2",
  state: "running",
}));

// jsdom has no PointerEvent, which Base UI's checkbox dispatches on a click.
class PointerEventStub extends dom.window.MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? "mouse";
  }
}
Object.defineProperty(dom.window, "PointerEvent", { configurable: true, value: PointerEventStub });
Object.defineProperty(globalThis, "PointerEvent", { configurable: true, value: PointerEventStub });

// jsdom has no layout: give a virtualized table's scroll box a height.
const prototype = dom.window.HTMLElement.prototype;
const element = dom.window.Element.prototype;
const offsetHeight = Object.getOwnPropertyDescriptor(prototype, "offsetHeight");
const clientHeight = Object.getOwnPropertyDescriptor(element, "clientHeight");
const boxHeight = (node: Element) =>
  node.classList.contains("fux-table-scroll") ? 400 : node.tagName === "THEAD" ? 40 : 0;
before(() => {
  Object.defineProperty(prototype, "offsetHeight", {
    configurable: true,
    get(this: HTMLElement) {
      return boxHeight(this);
    },
  });
  Object.defineProperty(element, "clientHeight", {
    configurable: true,
    get(this: Element) {
      return boxHeight(this);
    },
  });
});
after(() => {
  if (offsetHeight) Object.defineProperty(prototype, "offsetHeight", offsetHeight);
  if (clientHeight) Object.defineProperty(element, "clientHeight", clientHeight);
});
afterEach(() => cleanup());

const dataRows = (view: ReturnType<typeof render>) => [
  ...view.container.querySelectorAll<HTMLElement>("tbody tr.fux-table-row"),
];
const rowOf = (view: ReturnType<typeof render>, id: string) =>
  dataRows(view).find((row) => row.querySelector("th")?.textContent === id)!;
const rowBox = (view: ReturnType<typeof render>, name: string) =>
  view.getByRole("checkbox", { name: `Select ${name}` });
const active = () => (dom.window.document.activeElement as HTMLElement).querySelector("th")!;
const click = (target: Element, init: MouseEventInit = {}) =>
  act(async () => {
    fireEvent.click(target, init);
    await Promise.resolve();
  });
const press = (target: Element, key: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    fireEvent.keyDown(target, { key, ...init });
    await Promise.resolve();
  });

test("without onRowAction a row click selects, as before", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  await click(rowOf(view, "APPROVAL-2"));
  assert.deepEqual(changes.at(-1), ["APPROVAL-2"]);
  await press(rowOf(view, "APPROVAL-2"), "Enter");
  assert.equal(changes.length, 2, "Enter still selects");
  assert.ok(!rowOf(view, "APPROVAL-2").className.includes("cursor-pointer"));
});

test("onRowAction alone: a grid with one tab stop, no selection state, pointer rows", () => {
  const view = render(
    <Table label="Instances" rows={instances} columns={columns} onRowAction={() => {}} />,
  );
  const grid = view.getByRole("grid", { name: "Instances" });
  assert.equal(grid.getAttribute("aria-multiselectable"), null);
  const rows = dataRows(view);
  assert.deepEqual(
    rows.map((row) => row.tabIndex),
    [0, -1, -1, -1],
    "one tab stop into the table",
  );
  for (const row of rows) {
    assert.equal(row.getAttribute("aria-selected"), null, "nothing to select");
    assert.ok(row.className.includes("cursor-pointer"));
  }
});

test("a click on a row calls onRowAction with its id and row, and focuses the row", async () => {
  const calls: [string, Instance][] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      onRowAction={(id, row) => calls.push([id, row])}
    />,
  );
  const cell = rowOf(view, "APPROVAL-3").querySelectorAll("td")[1]!;
  await click(cell);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]![0], "APPROVAL-3");
  assert.equal(calls[0]![1], instances[2], "the row object itself");
  assert.equal(dom.window.document.activeElement, rowOf(view, "APPROVAL-3"));
  assert.equal(rowOf(view, "APPROVAL-3").tabIndex, 0, "the clicked row is the tab stop now");
});

test("Enter acts on the focused row; the arrows, Home and End only move", async () => {
  const calls: string[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      onRowAction={(id) => calls.push(id)}
    />,
  );
  const first = dataRows(view)[0]!;
  act(() => first.focus());
  await press(first, "ArrowDown");
  assert.equal(active().textContent, "APPROVAL-2");
  await press(dom.window.document.activeElement!, "End");
  assert.equal(active().textContent, "INTAKE-1");
  await press(dom.window.document.activeElement!, "Home");
  assert.equal(active().textContent, "APPROVAL-1");
  assert.deepEqual(calls, [], "moving does not act");
  await press(dom.window.document.activeElement!, " ");
  assert.deepEqual(calls, [], "Space is for selection, and there is none");
  await press(dom.window.document.activeElement!, "Enter");
  assert.deepEqual(calls, ["APPROVAL-1"]);
  for (const row of dataRows(view)) assert.equal(row.getAttribute("aria-selected"), null);
});

test("a click on a button, link or input inside a row keeps doing its own thing", async () => {
  const calls: string[] = [];
  const pressed: string[] = [];
  const withControls: TableColumn<Instance>[] = [
    ...columns,
    {
      id: "controls",
      label: "Controls",
      render: (row) => (
        <>
          <button type="button" onClick={() => pressed.push(row.id)}>
            Retry {row.id}
          </button>
          <a href={`#${row.id}`}>Logs</a>
          <input aria-label={`Note ${row.id}`} />
          <span role="button" tabIndex={-1}>
            More
          </span>
        </>
      ),
    },
  ];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={withControls}
      onRowAction={(id) => calls.push(id)}
    />,
  );
  const row = rowOf(view, "APPROVAL-2");
  await click(view.getByRole("button", { name: "Retry APPROVAL-2" }));
  await click(row.querySelector("a")!);
  await click(row.querySelector("input")!);
  await click(row.querySelector('span[role="button"]')!);
  assert.deepEqual(pressed, ["APPROVAL-2"]);
  assert.deepEqual(calls, [], "none of them opened the row");
  const button = view.getByRole("button", { name: "Retry APPROVAL-2" });
  await press(button, "Enter");
  assert.deepEqual(calls, [], "Enter on a control in the row is the control's");
  await click(row.querySelector("td")!);
  assert.deepEqual(calls, ["APPROVAL-2"], "the rest of the row does");
});

test("disabled rows do not act", async () => {
  const calls: string[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      isRowDisabled={(row) => row.state === "done"}
      onRowAction={(id) => calls.push(id)}
    />,
  );
  const disabled = rowOf(view, "APPROVAL-3");
  assert.equal(disabled.getAttribute("aria-disabled"), "true");
  assert.ok(disabled.className.includes("aria-disabled:cursor-default"));
  await click(disabled.querySelector("td")!);
  await press(disabled, "Enter");
  assert.deepEqual(calls, []);
  // The arrows skip it.
  const second = rowOf(view, "APPROVAL-2");
  act(() => second.focus());
  await press(second, "ArrowDown");
  assert.equal(active().textContent, "INTAKE-1");
});

test("with a checkbox column: Space and the checkbox select, Enter and a row click act", async () => {
  const calls: string[] = [];
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      defaultValue={["INTAKE-1"]}
      onValueChange={(ids) => changes.push(ids)}
      onRowAction={(id) => calls.push(id)}
    />,
  );
  await click(rowBox(view, "APPROVAL-1"));
  assert.deepEqual(changes.at(-1), ["INTAKE-1", "APPROVAL-1"]);
  assert.deepEqual(calls, [], "the checkbox selects, it does not act");
  await click(rowBox(view, "APPROVAL-1").closest("td")!);
  assert.deepEqual(changes.at(-1), ["INTAKE-1"], "the checkbox cell too");
  assert.deepEqual(calls, []);

  await click(rowOf(view, "APPROVAL-2").querySelectorAll("td")[1]!);
  assert.deepEqual(calls, ["APPROVAL-2"], "a row click acts");
  assert.equal(changes.length, 2, "and leaves the selection");

  const focused = rowOf(view, "APPROVAL-2");
  assert.equal(dom.window.document.activeElement, focused);
  await press(focused, " ");
  assert.deepEqual(changes.at(-1), ["INTAKE-1", "APPROVAL-2"], "Space adds the row");
  await press(focused, "Enter");
  assert.deepEqual(calls, ["APPROVAL-2", "APPROVAL-2"], "Enter acts");
  assert.equal(changes.length, 3, "and does not select");
  await press(focused, "ArrowDown");
  assert.equal(changes.length, 3, "moving does not select");
});

test("multiple without a checkbox column: a click acts, Ctrl, ⌘ and Shift clicks select", async () => {
  const calls: string[] = [];
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      onValueChange={(ids) => changes.push(ids)}
      onRowAction={(id) => calls.push(id)}
    />,
  );
  await click(rowOf(view, "APPROVAL-1").querySelector("td")!);
  assert.deepEqual(calls, ["APPROVAL-1"]);
  assert.equal(changes.length, 0, "a plain click does not select");
  await click(rowOf(view, "APPROVAL-2").querySelector("td")!, { ctrlKey: true });
  assert.deepEqual(changes.at(-1), ["APPROVAL-2"]);
  await click(rowOf(view, "INTAKE-1").querySelector("td")!, { metaKey: true });
  assert.deepEqual(changes.at(-1), ["APPROVAL-2", "INTAKE-1"]);
  await click(rowOf(view, "APPROVAL-1").querySelector("td")!, { shiftKey: true });
  assert.deepEqual(changes.at(-1), ["APPROVAL-1", "APPROVAL-2", "APPROVAL-3", "INTAKE-1"]);
  assert.deepEqual(calls, ["APPROVAL-1"], "modified clicks do not act");
  const focused = dom.window.document.activeElement!;
  await press(focused, "a", { ctrlKey: true });
  assert.equal(changes.at(-1)!.length, 4, "Ctrl or ⌘ A still selects all");
});

test("single selection with onRowAction: focus moves without selecting, Space selects", async () => {
  const calls: string[] = [];
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      defaultValue={["APPROVAL-1"]}
      onValueChange={(ids) => changes.push(ids)}
      onRowAction={(id) => calls.push(id)}
    />,
  );
  const first = rowOf(view, "APPROVAL-1");
  assert.equal(first.getAttribute("aria-selected"), "true");
  act(() => first.focus());
  await press(first, "ArrowDown");
  assert.equal(active().textContent, "APPROVAL-2");
  assert.equal(changes.length, 0, "selection does not follow focus when rows act");
  await press(dom.window.document.activeElement!, " ");
  assert.deepEqual(changes.at(-1), ["APPROVAL-2"]);
  await press(dom.window.document.activeElement!, "Enter");
  assert.deepEqual(calls, ["APPROVAL-2"]);
  assert.equal(changes.length, 1);
});

test("virtualized: a click acts, and Enter acts on a row reached by End", async () => {
  const calls: [string, Instance][] = [];
  const view = render(
    <Table
      label="Runs"
      rows={many}
      columns={columns}
      maxHeight={400}
      virtualized
      onRowAction={(id, row) => calls.push([id, row])}
    />,
  );
  assert.ok(dataRows(view).length < 40, "a window, not every row");
  await click(rowOf(view, "RUN-3").querySelector("td")!);
  assert.equal(calls.at(-1)![0], "RUN-3");
  await press(dom.window.document.activeElement!, "End");
  const last = dom.window.document.activeElement as HTMLElement;
  assert.equal(last.querySelector("th")!.textContent, "RUN-10000");
  assert.equal(last.getAttribute("aria-rowindex"), "10001");
  await press(last, "Enter");
  assert.equal(calls.at(-1)![0], "RUN-10000");
  assert.equal(calls.at(-1)![1], many.at(-1));
  await press(last, "PageUp");
  await press(dom.window.document.activeElement!, "Enter");
  assert.equal(calls.at(-1)![0], "RUN-9991", "PageUp moves a page of 9 rows, then Enter acts");
});
