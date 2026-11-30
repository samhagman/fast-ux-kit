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

const rowBox = (view: ReturnType<typeof render>, name: string) =>
  view.getByRole("checkbox", { name: `Select ${name}` });
const allBox = (view: ReturnType<typeof render>) =>
  view.getByRole("checkbox", { name: "Select all rows" });
const state = (box: HTMLElement) => box.getAttribute("aria-checked");
const click = (target: Element) =>
  act(async () => {
    fireEvent.click(target);
    await Promise.resolve();
  });

test("without selectionColumn a table has no checkboxes, as before", () => {
  const view = render(<Table label="Instances" rows={instances} columns={columns} multiple />);
  assert.equal(view.queryAllByRole("checkbox").length, 0);
  assert.equal(view.container.querySelectorAll("thead th").length, 3);
});

test("a checkbox column: one per row, named by the row, and select all in the header", () => {
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      defaultValue={["APPROVAL-2"]}
    />,
  );
  assert.equal(view.container.querySelectorAll("thead th").length, 4);
  for (const row of instances) rowBox(view, row.id);
  assert.equal(state(rowBox(view, "APPROVAL-2")), "true");
  assert.equal(state(rowBox(view, "APPROVAL-1")), "false");
  assert.equal(state(allBox(view)), "mixed", "some rows are picked");
});

test("ticking rows adds to the selection, and select all goes indeterminate, then checked", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  assert.equal(state(allBox(view)), "false");
  await click(rowBox(view, "APPROVAL-1"));
  await click(rowBox(view, "INTAKE-1"));
  assert.deepEqual(changes.at(-1), ["APPROVAL-1", "INTAKE-1"]);
  assert.equal(state(allBox(view)), "mixed");
  await click(rowBox(view, "APPROVAL-1"));
  assert.deepEqual(changes.at(-1), ["INTAKE-1"], "ticking again removes only that row");
  await click(allBox(view));
  assert.deepEqual(
    changes.at(-1),
    instances.map((row) => row.id),
  );
  assert.equal(state(allBox(view)), "true");
  for (const row of instances) assert.equal(state(rowBox(view, row.id)), "true");
  await click(allBox(view));
  assert.deepEqual(changes.at(-1), [], "select all again clears");
});

test("select all skips disabled rows, and a disabled row's checkbox is disabled", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      isRowDisabled={(row) => row.state === "done"}
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  assert.equal(rowBox(view, "APPROVAL-3").getAttribute("aria-disabled"), "true");
  await click(allBox(view));
  assert.deepEqual(changes.at(-1), ["APPROVAL-1", "APPROVAL-2", "INTAKE-1"]);
  assert.equal(state(allBox(view)), "true", "every row that can be picked is picked");
});

test("controlled: the checkboxes show value, and a tick only asks for a change", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      value={["APPROVAL-1"]}
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  await click(rowBox(view, "APPROVAL-2"));
  assert.deepEqual(changes.at(-1), ["APPROVAL-1", "APPROVAL-2"]);
  assert.equal(state(rowBox(view, "APPROVAL-2")), "false", "value has not changed");
  view.rerender(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      value={["APPROVAL-1", "APPROVAL-2"]}
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  assert.equal(state(rowBox(view, "APPROVAL-2")), "true");
});

test("the keyboard: rows stay the tab stops, Space ticks the focused row, select all is reachable", async () => {
  const view = render(
    <Table label="Instances" rows={instances} columns={columns} multiple selectionColumn />,
  );
  for (const row of instances) assert.equal(rowBox(view, row.id).tabIndex, -1);
  assert.notEqual(allBox(view).tabIndex, -1, "select all takes Tab, like a sort button");
  const first = view.container.querySelector<HTMLElement>("tbody tr.fux-table-row")!;
  assert.equal(first.tabIndex, 0);
  await act(async () => {
    first.focus();
    fireEvent.keyDown(first, { key: " " });
  });
  assert.equal(state(rowBox(view, "APPROVAL-1")), "true");
  await act(async () => {
    fireEvent.keyDown(first, { key: "ArrowDown" });
  });
  const second = document.activeElement as HTMLElement;
  await act(async () => {
    fireEvent.keyDown(second, { key: " " });
  });
  assert.equal(state(rowBox(view, "APPROVAL-1")), "true", "Space adds, it does not replace");
  assert.equal(state(rowBox(view, "APPROVAL-2")), "true");
});

test("touch: the whole checkbox cell ticks, and leaves the other rows alone", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      defaultValue={["APPROVAL-1"]}
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  const cell = rowBox(view, "INTAKE-1").closest("td")!;
  await click(cell);
  assert.deepEqual(changes.at(-1), ["APPROVAL-1", "INTAKE-1"]);
  assert.equal(
    document.activeElement,
    cell.closest("tr"),
    "the row takes focus, so the keys carry on from it",
  );
});

test("single selection: a checkbox per row, no select all, and a tick can be taken back", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      selectionColumn
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  assert.equal(view.queryByRole("checkbox", { name: "Select all rows" }), null);
  await click(rowBox(view, "APPROVAL-1"));
  await click(rowBox(view, "APPROVAL-2"));
  assert.deepEqual(changes.at(-1), ["APPROVAL-2"]);
  await click(rowBox(view, "APPROVAL-2"));
  assert.deepEqual(changes.at(-1), []);
});

test("rowLabel names each row's checkbox", () => {
  const view = render(
    <Table
      label="Instances"
      rows={instances}
      columns={columns}
      multiple
      selectionColumn
      rowLabel={(row) => `${row.id} on ${row.machine}`}
    />,
  );
  rowBox(view, "APPROVAL-1 on approval@3");
});

test("virtualized: 10,000 rows, select all in one change, and the spacers span the new column", async () => {
  const changes: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Runs"
      rows={many}
      columns={columns}
      maxHeight={400}
      multiple
      selectionColumn
      virtualized
      onValueChange={(ids) => changes.push(ids)}
    />,
  );
  const mounted = view.container.querySelectorAll("tbody tr.fux-table-row");
  assert.ok(mounted.length < 40, `a window, not every row (${mounted.length})`);
  assert.equal(view.getAllByRole("checkbox").length, mounted.length + 1);
  const spacer = view.container.querySelector("tr.fux-table-spacer td");
  assert.equal(spacer?.getAttribute("colspan"), "4");
  await click(rowBox(view, "RUN-2"));
  assert.equal(state(allBox(view)), "mixed");
  await click(allBox(view));
  assert.equal(changes.length, 2, "one change for all 10,000");
  assert.equal(changes.at(-1)!.length, 10_000);
  assert.equal(state(allBox(view)), "true");
});

test("loading and empty states span the checkbox column", () => {
  const loading = render(
    <Table label="Instances" rows={[]} columns={columns} multiple selectionColumn loading />,
  );
  assert.equal(loading.container.querySelector("tbody tr")!.children.length, 4);
  cleanup();
  const empty = render(
    <Table label="Instances" rows={[]} columns={columns} multiple selectionColumn />,
  );
  assert.equal(empty.container.querySelector("tbody td")!.getAttribute("colspan"), "4");
  assert.equal(
    empty.getByRole("checkbox", { name: "Select all rows" }).getAttribute("aria-disabled"),
    "true",
    "nothing to select",
  );
});
