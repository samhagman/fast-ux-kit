import { dom } from "./components-dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "../src/components/ui/command.js";

Object.defineProperty(globalThis, "AbortController", {
  configurable: true,
  value: dom.window.AbortController,
});
afterEach(() => cleanup());

async function type(view: ReturnType<typeof render>, value: string) {
  const input = view.getByRole("combobox", { name: "Search" });
  await act(async () => {
    input.focus();
    fireEvent.input(input, { target: { value }, inputType: "insertText" });
    await Promise.resolve();
  });
}
async function press(view: ReturnType<typeof render>, key: string) {
  const input = view.getByRole("combobox", { name: "Search" });
  await act(async () => {
    fireEvent.keyDown(input, { key });
    await Promise.resolve();
  });
}
const shown = (element: Element) => !element.closest("[hidden]");
const order = (element: Element) => Number((element as HTMLElement).style.order || 0);
/** Sorts elements the way a flex box lays them out: by `order`, then by source order. */
const laidOut = <E extends Element>(elements: E[]) =>
  elements
    .map((element, index) => ({ element, index }))
    .sort((a, b) => order(a.element) - order(b.element) || a.index - b.index)
    .map(({ element }) => element);
/** What a reader sees, top to bottom: group headings and the items that show. */
function seen(view: ReturnType<typeof render>) {
  const list = view.container.querySelector('[data-slot="command-list"]')!;
  const lines: string[] = [];
  const visit = (parent: Element) => {
    for (const child of laidOut([...parent.children].filter(shown))) {
      if (child.matches("[cmdk-group]")) visit(child);
      else if (child.matches("[cmdk-group-heading]")) lines.push(`# ${child.textContent}`);
      else if (child.matches("[cmdk-item]")) lines.push(child.textContent ?? "");
    }
  };
  visit(list);
  return lines;
}
/** The list's top level as laid out: group headings, loose items and separators ("---"). */
function outline(view: ReturnType<typeof render>) {
  const list = view.container.querySelector('[data-slot="command-list"]')!;
  return laidOut([...list.children].filter(shown))
    .map((child) =>
      child.matches("[cmdk-group]")
        ? `# ${child.querySelector("[cmdk-group-heading]")?.textContent}`
        : child.matches('[data-slot="command-separator"]')
          ? "---"
          : child.matches("[cmdk-item]")
            ? (child.textContent ?? "")
            : null,
    )
    .filter((line) => line !== null);
}
const highlighted = (view: ReturnType<typeof render>) =>
  view.container.querySelector('[cmdk-item][data-selected="true"]')?.textContent;

function Palette({ filter }: { filter?: (value: string, search: string, k?: string[]) => number }) {
  return (
    <Command label="Commands" filter={filter}>
      <CommandInput aria-label="Search" />
      <CommandList>
        <CommandEmpty>No matching commands.</CommandEmpty>
        <CommandGroup heading="Docs">
          <CommandItem value="docs/approvals">Read about approvals</CommandItem>
          <CommandItem value="docs/cli">CLI reference</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Go to">
          <CommandItem value="instance/APPROVAL-2" keywords={["role:owner"]}>
            Cancel APPROVAL-2
          </CommandItem>
          <CommandItem value="instance/APPROVAL-1">APPROVAL-1</CommandItem>
          <CommandItem value="machine/approval@3">approval@3</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Appearance">
          <CommandItem value="theme/dark">Switch to dark theme</CommandItem>
          <CommandItem value="theme/light">Switch to light theme</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

test("letters typed in order match, even apart", async () => {
  const view = render(<Palette />);
  await type(view, "sdt");
  assert.deepEqual(seen(view), ["# Appearance", "Switch to dark theme"]);
  await type(view, "clir");
  assert.deepEqual(seen(view), ["# Docs", "CLI reference"]);
  await type(view, "zq");
  assert.deepEqual(seen(view), [], "nothing matches");
  view.getByText("No matching commands.");
});

test("the best match comes first, in its group and among groups", async () => {
  const view = render(<Palette />);
  await type(view, "approval-1");
  assert.deepEqual(
    seen(view).slice(0, 2),
    ["# Go to", "APPROVAL-1"],
    "the exact name leads, though its group and the item come later in the source",
  );
  await type(view, "appr");
  const lines = seen(view);
  assert.equal(lines[0], "# Go to", "the group with the best match leads");
  assert.ok(
    lines.indexOf("approval@3") < lines.indexOf("Cancel APPROVAL-2"),
    "a match at the start of the text beats one later in it",
  );
  assert.ok(lines.includes("# Docs") && lines.includes("Read about approvals"));
});

test("a match at the start of a word beats one inside a word", async () => {
  const view = render(
    <Command label="Commands">
      <CommandInput aria-label="Search" />
      <CommandList>
        <CommandItem value="undo">Undo the last step</CommandItem>
        <CommandItem value="add">Add a machine</CommandItem>
        <CommandItem value="dark">Dark theme</CommandItem>
      </CommandList>
    </Command>,
  );
  await type(view, "d");
  assert.equal(seen(view)[0], "Dark theme");
  await type(view, "th");
  assert.equal(seen(view)[0], "Dark theme", "'th' starts 'theme', and only sits inside 'the'");
});

test("the first match is highlighted and the arrow keys follow the ranked order", async () => {
  const view = render(<Palette />);
  await type(view, "approval-1");
  assert.equal(highlighted(view), "APPROVAL-1");
  await type(view, "appr");
  const items = seen(view).filter((line) => !line.startsWith("# "));
  assert.equal(highlighted(view), items[0]);
  await press(view, "ArrowDown");
  assert.equal(highlighted(view), items[1]);
  await press(view, "ArrowDown");
  assert.equal(highlighted(view), items[2]);
});

test("clearing the query puts everything back in source order", async () => {
  const view = render(<Palette />);
  const before = seen(view);
  await type(view, "appr");
  assert.notDeepEqual(seen(view), before);
  await type(view, "");
  assert.deepEqual(seen(view), before);
  assert.deepEqual(before.slice(0, 3), ["# Docs", "Read about approvals", "CLI reference"]);
});

test("a filter prop still decides what matches, and its scores rank the rows", async () => {
  // Matches by value prefix only, and ranks the theme rows light first.
  const filter = (value: string, search: string) =>
    value.startsWith(search) ? (value.endsWith("light") ? 2 : 1) : 0;
  const view = render(<Palette filter={filter} />);
  await type(view, "theme/");
  assert.deepEqual(seen(view), ["# Appearance", "Switch to light theme", "Switch to dark theme"]);
  await type(view, "sdt");
  assert.deepEqual(seen(view), [], "the default fuzzy match is off when filter is given");
});

test("keywords match too", async () => {
  const view = render(<Palette />);
  await type(view, "owner");
  assert.deepEqual(seen(view), ["# Go to", "Cancel APPROVAL-2"]);
});

test("one separator shows between each pair of groups that show, in whatever order", async () => {
  // Scores fixed per query, so each case is exact.
  const scores: Record<string, Record<string, number>> = {
    kept: { one: 2, three: 1 },
    swapped: { one: 1, three: 2 },
    all: { one: 1, two: 3, three: 2 },
  };
  const filter = (value: string, search: string) => scores[search]?.[value] ?? 0;
  const view = render(
    <Command label="Commands" filter={filter}>
      <CommandInput aria-label="Search" />
      <CommandList>
        <CommandGroup heading="One">
          <CommandItem value="one">First</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Two">
          <CommandItem value="two">Second</CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Three">
          <CommandItem value="three">Third</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>,
  );
  assert.deepEqual(outline(view), ["# One", "---", "# Two", "---", "# Three"]);
  await type(view, "kept");
  assert.deepEqual(outline(view), ["# One", "---", "# Three"], "the hidden group's goes with it");
  await type(view, "swapped");
  assert.deepEqual(outline(view), ["# Three", "---", "# One"]);
  await type(view, "all");
  assert.deepEqual(outline(view), ["# Two", "---", "# Three", "---", "# One"]);
  await type(view, "");
  assert.deepEqual(outline(view), ["# One", "---", "# Two", "---", "# Three"]);
});

test("an alwaysRender separator stays between the groups around it", async () => {
  const view = render(
    <Command label="Commands">
      <CommandInput aria-label="Search" />
      <CommandList>
        <CommandGroup heading="Appearance">
          <CommandItem value="dark">Switch to dark theme</CommandItem>
        </CommandGroup>
        <CommandSeparator alwaysRender />
        <CommandGroup heading="Notes">
          <CommandItem value="new">New note</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>,
  );
  await type(view, "dark");
  assert.deepEqual(outline(view), ["# Appearance", "---"], "after the group, not above it");
});

test("items outside any group rank among the groups", async () => {
  const view = render(
    <Command label="Commands">
      <CommandInput aria-label="Search" />
      <CommandList>
        <CommandGroup heading="Docs">
          <CommandItem value="docs">Read about approvals</CommandItem>
        </CommandGroup>
        <CommandItem value="APPROVAL-1">APPROVAL-1</CommandItem>
      </CommandList>
    </Command>,
  );
  await type(view, "approval-1");
  assert.deepEqual(outline(view), ["APPROVAL-1"]);
  await type(view, "approval");
  assert.deepEqual(outline(view), ["APPROVAL-1", "# Docs"]);
});
