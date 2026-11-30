import { browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { TagGroup } from "../src/components/collections.js";

afterEach(async () => {
  await act(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

function Filters({ initial, keep }: { initial: string[]; keep?: boolean }) {
  const [tags, setTags] = React.useState(initial);
  return (
    <>
      <TagGroup
        label="Filters"
        tags={tags}
        emptyState="No filters. Every instance shows."
        onRemove={(tag) => {
          if (!keep) setTags((all) => all.filter((t) => t !== tag));
        }}
      />
      <button type="button">After</button>
    </>
  );
}

/* the remove button goes with its tag, so without help focus falls to the page body */
/* compare names, not elements: a failed assert would print a whole jsdom tree */
const focused = () => {
  const el = document.activeElement as HTMLElement | null;
  return el ? (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName) : "";
};
const removeWith = (button: HTMLElement) => {
  button.focus();
  fireEvent.click(button);
};

test("TagGroup moves focus to the next tag's remove button after a removal", () => {
  const view = render(
    <Filters initial={["Status: waiting", "Machine: approval", "Updated: today"]} />,
  );
  removeWith(view.getByRole("button", { name: "Remove Status: waiting" }));
  assert.equal(focused(), "Remove Machine: approval");
});

test("TagGroup moves focus to the previous tag when the last one goes", () => {
  const view = render(
    <Filters initial={["Status: waiting", "Machine: approval", "Updated: today"]} />,
  );
  removeWith(view.getByRole("button", { name: "Remove Updated: today" }));
  assert.equal(focused(), "Remove Machine: approval");
});

test("TagGroup moves focus to the group, with its empty state, when no tags are left", () => {
  const view = render(<Filters initial={["Status: waiting"]} />);
  removeWith(view.getByRole("button", { name: "Remove Status: waiting" }));
  const group = view.getByRole("group", { name: "Filters" });
  assert.equal(document.activeElement === group, true);
  assert.equal(group.getAttribute("tabindex"), "-1");
  assert.ok(group.textContent?.includes("No filters. Every instance shows."));
});

test("TagGroup leaves focus alone when the owner keeps the tag", () => {
  const view = render(<Filters initial={["Status: waiting", "Machine: approval"]} keep />);
  const remove = view.getByRole("button", { name: "Remove Status: waiting" });
  removeWith(remove);
  assert.equal(focused(), "Remove Status: waiting");
});

test("TagGroup doesn't take focus back once it has moved elsewhere", () => {
  const view = render(<Filters initial={["Status: waiting", "Machine: approval"]} />);
  const remove = view.getByRole("button", { name: "Remove Status: waiting" });
  remove.focus();
  act(() => {
    remove.click();
    view.getByRole("button", { name: "After" }).focus();
  });
  assert.equal(focused(), "After");
});
