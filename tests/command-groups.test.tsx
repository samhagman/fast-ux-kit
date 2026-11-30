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

function Palette({ pinned = false }: { pinned?: boolean }) {
  return (
    <Command label="Commands">
      <CommandInput aria-label="Search commands" />
      <CommandList>
        <CommandEmpty>No matching commands.</CommandEmpty>
        <CommandGroup heading="Appearance" data-testid="appearance">
          <CommandItem value="light">Switch to light theme</CommandItem>
          <CommandItem value="dark">Switch to dark theme</CommandItem>
        </CommandGroup>
        <CommandSeparator data-testid="first-separator" />
        <CommandGroup heading="Notes" data-testid="notes">
          <CommandItem value="new">New note</CommandItem>
          {pinned ? (
            <CommandItem value="help" forceMount>
              Help
            </CommandItem>
          ) : null}
        </CommandGroup>
        <CommandSeparator data-testid="second-separator" />
        <CommandGroup heading="Machines" data-testid="machines">
          <CommandItem value="approval@3">Open approval@3</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

function shown(element: Element | null) {
  assert.ok(element, "the element is rendered");
  return !element.closest("[hidden]");
}

async function type(view: ReturnType<typeof render>, value: string) {
  const input = view.getByRole("combobox", { name: "Search commands" });
  await act(async () => {
    input.focus();
    fireEvent.input(input, { target: { value }, inputType: "insertText" });
    await Promise.resolve();
  });
}

function headings(view: ReturnType<typeof render>) {
  return [...view.container.querySelectorAll("[cmdk-group-heading]")]
    .filter((heading) => shown(heading))
    .map((heading) => heading.textContent);
}

test("a group whose items all miss the query hides, heading and all", async () => {
  const view = render(<Palette />);
  assert.deepEqual(headings(view), ["Appearance", "Notes", "Machines"]);
  await type(view, "dark");
  assert.deepEqual(headings(view), ["Appearance"], "only the group with a match keeps its heading");
  assert.equal(shown(view.getByTestId("notes")), false);
  assert.equal(shown(view.getByTestId("machines")), false);
  assert.equal(
    view.getByRole("group", { name: "Appearance" }).querySelectorAll("[cmdk-item]").length,
    1,
    "the matching group still lists its match",
  );
  await type(view, "");
  assert.deepEqual(
    headings(view),
    ["Appearance", "Notes", "Machines"],
    "clearing brings them back",
  );
});

test("a separator shows only between groups that both still show", async () => {
  const view = render(<Palette />);
  assert.equal(shown(view.getByTestId("first-separator")), true);
  assert.equal(shown(view.getByTestId("second-separator")), true);

  await type(view, "dark");
  assert.equal(shown(view.getByTestId("first-separator")), false, "nothing shows after it");
  assert.equal(shown(view.getByTestId("second-separator")), false);

  await type(view, "approval");
  assert.equal(shown(view.getByTestId("first-separator")), false, "nothing shows before it");
  assert.equal(shown(view.getByTestId("second-separator")), false);

  await type(view, "o");
  assert.deepEqual(headings(view), ["Appearance", "Notes", "Machines"]);
  assert.equal(shown(view.getByTestId("first-separator")), true);
  assert.equal(shown(view.getByTestId("second-separator")), true);

  await type(view, "new");
  assert.deepEqual(headings(view), ["Notes"]);
  assert.equal(shown(view.getByTestId("first-separator")), false);
  assert.equal(shown(view.getByTestId("second-separator")), false);
});

test("a separator with alwaysRender stays, as before", async () => {
  const view = render(
    <Command label="Commands">
      <CommandInput aria-label="Search commands" />
      <CommandList>
        <CommandGroup heading="Appearance">
          <CommandItem value="dark">Switch to dark theme</CommandItem>
        </CommandGroup>
        <CommandSeparator alwaysRender data-testid="separator" />
        <CommandGroup heading="Notes">
          <CommandItem value="new">New note</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>,
  );
  await type(view, "dark");
  assert.equal(shown(view.getByTestId("separator")), true);
});

test("a forceMount item keeps its group's heading", async () => {
  const view = render(<Palette pinned />);
  await type(view, "dark");
  assert.deepEqual(headings(view), ["Appearance", "Notes"]);
  assert.equal(shown(view.getByTestId("first-separator")), true);
  assert.equal(shown(view.getByTestId("second-separator")), false);
});

test("a group with no items of its own is left alone", async () => {
  const view = render(
    <Command label="Commands">
      <CommandInput aria-label="Search commands" />
      <CommandList>
        <CommandGroup heading="Tips" data-testid="tips">
          <p>Type a machine name.</p>
        </CommandGroup>
        <CommandGroup heading="Appearance">
          <CommandItem value="dark">Switch to dark theme</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>,
  );
  await type(view, "zzz");
  assert.equal(shown(view.getByTestId("tips")), true);
});

test("filtering off keeps every group", async () => {
  const view = render(
    <Command label="Commands" shouldFilter={false}>
      <CommandInput aria-label="Search commands" />
      <CommandList>
        <CommandGroup heading="Appearance">
          <CommandItem value="dark">Switch to dark theme</CommandItem>
        </CommandGroup>
        <CommandSeparator data-testid="separator" />
        <CommandGroup heading="Notes">
          <CommandItem value="new">New note</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>,
  );
  await type(view, "dark");
  assert.deepEqual(headings(view), ["Appearance", "Notes"]);
  assert.equal(shown(view.getByTestId("separator")), true);
});
