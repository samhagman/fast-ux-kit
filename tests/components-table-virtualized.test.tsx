import { dom } from "./components-dom.js";
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { ListBox, Table, type TableColumn } from "../src/components/index.js";

interface Run {
  id: string;
  machine: string;
  step: number;
}
const runs: Run[] = Array.from({ length: 10_000 }, (_, index) => ({
  id: `RUN-${index + 1}`,
  machine: index % 2 ? "review" : "intake",
  step: index,
}));
const columns: TableColumn<Run>[] = [
  { id: "id", label: "Run", isRowHeader: true, allowsSorting: true, render: (row) => row.id },
  { id: "machine", label: "Machine", render: (row) => row.machine },
  { id: "step", label: "Step", numeric: true, allowsSorting: true, render: (row) => row.step },
];

// jsdom has no layout: give the table's scroll box a height, as a bounded parent would.
const prototype = dom.window.HTMLElement.prototype;
const offsetHeight = Object.getOwnPropertyDescriptor(prototype, "offsetHeight");
const clientHeight = Object.getOwnPropertyDescriptor(dom.window.Element.prototype, "clientHeight");
const element = dom.window.Element.prototype;
const scrollHeight = Object.getOwnPropertyDescriptor(element, "scrollHeight");
const boxHeight = (element: Element) =>
  element.classList.contains("fux-table-scroll") ? 400 : element.tagName === "THEAD" ? 40 : 0;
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
  // The header and every row, mounted or not: what the spacer rows give a real browser.
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    get(this: Element) {
      const table = this.classList.contains("fux-table-scroll") && this.querySelector("table");
      return table ? Number(table.getAttribute("aria-rowcount") ?? 0) * 40 : 0;
    },
  });
});
after(() => {
  if (offsetHeight) Object.defineProperty(prototype, "offsetHeight", offsetHeight);
  if (clientHeight) Object.defineProperty(element, "clientHeight", clientHeight);
  if (scrollHeight) Object.defineProperty(element, "scrollHeight", scrollHeight);
});
afterEach(() => cleanup());

const dataRows = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>("tbody tr.fux-table-row"),
];

test("a virtualized table mounts only the rows in view, and says how many there are", () => {
  const view = render(
    <Table label="Runs" rows={runs} columns={columns} maxHeight={400} virtualized />,
  );
  const mounted = dataRows(view.container);
  assert.ok(mounted.length >= 9, `fills the 400px view (${mounted.length} rows)`);
  assert.ok(mounted.length <= 30, `10,000 rows mount a window, not all (${mounted.length} rows)`);
  const table = view.getByRole("table", { name: "Runs" });
  assert.equal(table.getAttribute("aria-rowcount"), "10001", "the header is row 1");
  assert.equal(view.container.querySelector("thead tr")!.getAttribute("aria-rowindex"), "1");
  assert.equal(mounted[0]!.getAttribute("aria-rowindex"), "2");
  assert.equal(mounted[0]!.textContent, "RUN-1intake0");
  assert.equal(
    view.container.querySelector(".fux-table-scroll")!.getAttribute("data-virtualized"),
    "true",
  );
  // The rows outside the view are one spacer, as tall as they would be.
  const spacer = view.container.querySelector<HTMLElement>("tbody tr.fux-table-spacer td")!;
  assert.equal(spacer.parentElement!.getAttribute("aria-hidden"), "true");
  assert.equal(spacer.style.height, `${(10_000 - mounted.length) * 40}px`);
  assert.ok(table.classList.contains("table-fixed"), "columns keep their widths while scrolling");
});

test("a virtualized table follows density and rowHeight for the spacer", () => {
  const view = render(
    <Table label="Runs" rows={runs} columns={columns} density="compact" virtualized />,
  );
  const compact = dataRows(view.container);
  assert.equal(compact[0]!.style.height, "32px");
  view.rerender(<Table label="Runs" rows={runs} columns={columns} rowHeight={56} virtualized />);
  const tall = dataRows(view.container);
  assert.equal(tall[0]!.style.height, "56px");
  assert.equal(
    view.container.querySelector<HTMLElement>("tbody tr.fux-table-spacer td")!.style.height,
    `${(10_000 - tall.length) * 56}px`,
  );
});

test("End, Home and PageDown reach rows that were not mounted, and focus them", () => {
  const view = render(
    <Table label="Runs" rows={runs} columns={columns} maxHeight={400} multiple virtualized />,
  );
  const first = dataRows(view.container)[0]!;
  assert.equal(first.tabIndex, 0, "the first row is the tab stop");
  act(() => first.focus());
  fireEvent.keyDown(first, { key: "End" });
  const last = dom.window.document.activeElement as HTMLElement;
  assert.equal(last.querySelector("th")!.textContent, "RUN-10000");
  assert.equal(last.getAttribute("aria-rowindex"), "10001");
  const scroll = view.container.querySelector<HTMLElement>(".fux-table-scroll")!;
  assert.ok(scroll.scrollTop > 390_000, `the box scrolled to the end (${scroll.scrollTop})`);
  assert.ok(dataRows(view.container).length <= 60, "still a window");

  fireEvent.keyDown(last, { key: "Home" });
  const home = dom.window.document.activeElement as HTMLElement;
  assert.equal(home.querySelector("th")!.textContent, "RUN-1");
  // 400px box, 40px header, 40px rows: a page is 9 rows.
  fireEvent.keyDown(home, { key: "PageDown" });
  assert.equal(
    (dom.window.document.activeElement as HTMLElement).querySelector("th")!.textContent,
    "RUN-10",
  );
  fireEvent.keyDown(dom.window.document.activeElement!, { key: "PageUp" });
  assert.equal(
    (dom.window.document.activeElement as HTMLElement).querySelector("th")!.textContent,
    "RUN-1",
  );
});

test("the focused row stays mounted when the view moves away from it", () => {
  const view = render(
    <Table label="Runs" rows={runs} columns={columns} maxHeight={400} multiple virtualized />,
  );
  const first = dataRows(view.container)[0]!;
  act(() => first.focus());
  const scroll = view.container.querySelector<HTMLElement>(".fux-table-scroll")!;
  act(() => {
    scroll.scrollTop = 200_000;
    fireEvent.scroll(scroll);
  });
  const mounted = dataRows(view.container);
  assert.equal(mounted[0]!.querySelector("th")!.textContent, "RUN-1", "the tab stop is kept");
  assert.equal(dom.window.document.activeElement, mounted[0]);
  assert.ok(Number(mounted[1]!.getAttribute("aria-rowindex")) > 4900, "the view moved on");
  assert.ok(mounted.length <= 40);
  // One spacer between the kept row and the view, one after the view.
  assert.equal(view.container.querySelectorAll("tbody tr.fux-table-spacer").length, 2);
});

test("select all picks 10,000 rows in one report, and a click replaces it", () => {
  const reports: (readonly string[])[] = [];
  const view = render(
    <Table
      label="Runs"
      rows={runs}
      columns={columns}
      maxHeight={400}
      multiple
      virtualized
      onValueChange={(ids) => reports.push(ids)}
    />,
  );
  const first = dataRows(view.container)[0]!;
  act(() => first.focus());
  const started = performance.now();
  fireEvent.keyDown(first, { key: "a", ctrlKey: true });
  const elapsed = performance.now() - started;
  assert.equal(reports.length, 1);
  assert.equal(reports[0]!.length, 10_000);
  assert.ok(
    dataRows(view.container).every((row) => row.getAttribute("aria-selected") === "true"),
    "every mounted row is selected",
  );
  assert.ok(elapsed < 1000, `select all stays fast (${Math.round(elapsed)}ms)`);
  fireEvent.click(dataRows(view.container)[2]!);
  assert.deepEqual(reports.at(-1), ["RUN-3"]);
});

test("a virtualized table sorts all its rows and keeps loading and empty states", () => {
  const view = render(
    <Table label="Runs" rows={runs} columns={columns} maxHeight={400} virtualized />,
  );
  fireEvent.click(view.getByRole("button", { name: /Step/ }));
  fireEvent.click(view.getByRole("button", { name: /Step/ }));
  assert.equal(dataRows(view.container)[0]!.querySelector("th")!.textContent, "RUN-10000");
  view.rerender(<Table label="Runs" rows={runs} columns={columns} virtualized loading />);
  assert.equal(view.container.querySelectorAll("tbody tr").length, 3);
  assert.equal(view.getByRole("table").getAttribute("aria-rowcount"), null);
  view.rerender(<Table label="Runs" rows={[]} columns={columns} virtualized />);
  assert.match(view.container.textContent ?? "", /No rows/);
});

test("a table without virtualized renders every row, as before", () => {
  const view = render(
    <Table label="Runs" rows={runs.slice(0, 120)} columns={columns} maxHeight={400} multiple />,
  );
  assert.equal(dataRows(view.container).length, 120);
  const table = view.getByRole("grid", { name: "Runs" });
  assert.equal(table.getAttribute("aria-rowcount"), null);
  assert.equal(dataRows(view.container)[0]!.getAttribute("aria-rowindex"), null);
  assert.equal(view.container.querySelector(".fux-table-spacer"), null);
  assert.ok(!table.classList.contains("table-fixed"));
  const first = dataRows(view.container)[0]!;
  act(() => first.focus());
  fireEvent.keyDown(first, { key: "PageDown" });
  assert.equal(dom.window.document.activeElement, first, "PageDown is the browser's, as before");
  fireEvent.keyDown(first, { key: "End" });
  assert.equal(
    (dom.window.document.activeElement as HTMLElement).querySelector("th")!.textContent,
    "RUN-120",
  );
});

test("a list box still selects and moves as before", () => {
  const picked: (readonly string[])[] = [];
  const view = render(
    <ListBox
      label="Machines"
      multiple
      options={[
        { id: "intake", label: "Intake" },
        { id: "review", label: "Review" },
        { id: "archive", label: "Archive", disabled: true },
      ]}
      onValueChange={(ids) => picked.push(ids)}
    />,
  );
  const options = view.getAllByRole("option");
  fireEvent.click(options[0]!);
  fireEvent.click(options[1]!, { ctrlKey: true });
  assert.deepEqual(picked.at(-1), ["intake", "review"]);
  fireEvent.click(options[2]!);
  assert.deepEqual(picked.at(-1), ["intake", "review"], "a disabled option is not picked");
  assert.equal(options[1]!.getAttribute("aria-selected"), "true");
});
