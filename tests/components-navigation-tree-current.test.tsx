import { dom, browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { NavigationTree, Tree, type TreeNode } from "../src/components/collections.js";

Object.defineProperty(dom.window.Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
});
afterEach(async () => {
  await act(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

const pages: TreeNode[] = [
  {
    id: "foundations",
    label: "Foundations",
    children: [
      { id: "statechart", label: "Statechart style", href: "#statechart" },
      { id: "color", label: "Colour", href: "#color" },
    ],
  },
  { id: "components", label: "Components", href: "#components" },
  { id: "drafts", label: "Drafts" },
];

/** The links that say they are the current page, by name. */
function currentLinks(container: HTMLElement) {
  return [...container.querySelectorAll('a[aria-current="page"]')].map((a) => a.textContent);
}

test("the selected row's link is the current page", () => {
  const view = render(
    <NavigationTree
      label="Sections"
      items={pages}
      defaultExpandedIds={["foundations"]}
      defaultValue={["statechart"]}
    />,
  );
  const row = view.getByRole("treeitem", { name: "Statechart style" });
  assert.equal(row.getAttribute("aria-selected"), "true");
  assert.equal(
    view.getByRole("link", { name: "Statechart style" }).getAttribute("aria-current"),
    "page",
  );
  assert.deepEqual(currentLinks(view.container), ["Statechart style"]);
});

test("the current page follows the selection, controlled and by click", () => {
  function Nav({ value }: { value: readonly string[] }) {
    return (
      <NavigationTree
        label="Sections"
        items={pages}
        defaultExpandedIds={["foundations"]}
        value={value}
      />
    );
  }
  const view = render(<Nav value={["components"]} />);
  assert.deepEqual(currentLinks(view.container), ["Components"]);
  view.rerender(<Nav value={["color"]} />);
  assert.deepEqual(currentLinks(view.container), ["Colour"]);
  view.rerender(<Nav value={[]} />);
  assert.deepEqual(currentLinks(view.container), []);
  cleanup();

  const own = render(
    <NavigationTree label="Sections" items={pages} defaultExpandedIds={["foundations"]} />,
  );
  assert.deepEqual(currentLinks(own.container), []);
  fireEvent.click(own.getByRole("treeitem", { name: "Colour" }));
  assert.equal(own.getByRole("treeitem", { name: "Colour" }).getAttribute("aria-selected"), "true");
  assert.deepEqual(currentLinks(own.container), ["Colour"]);
});

test("the current page is on the server's markup too", () => {
  const markup = renderToString(
    <NavigationTree label="Sections" items={pages} defaultValue={["components"]} />,
  );
  assert.match(markup, /<a [^>]*aria-current="page"[^>]*>Components/);
  assert.equal(markup.match(/aria-current/g)?.length, 1);
});

test("only one page can be current, and a plain tree never says it", () => {
  const many = render(
    <NavigationTree
      label="Sections"
      items={pages}
      multiple
      defaultExpandedIds={["foundations"]}
      defaultValue={["components", "color"]}
    />,
  );
  assert.deepEqual(currentLinks(many.container), []);
  cleanup();
  const plain = render(<Tree label="Files" items={pages} defaultValue={["components"]} />);
  assert.equal(plain.container.querySelector("[aria-current]"), null);
  cleanup();
  // A selected row without a link stays a selected row: there is no link to mark.
  const unlinked = render(
    <NavigationTree label="Sections" items={pages} defaultValue={["drafts"]} />,
  );
  assert.equal(unlinked.container.querySelector("[aria-current]"), null);
});
