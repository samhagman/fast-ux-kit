import { dom, browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { afterEach } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Button, IconButton } from "../src/components/basic.js";

const RAIL = '[data-slot="button-loading-rail"]';
const LABEL = '[data-slot="button-label"]';

afterEach(async () => {
  await act(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

test("a loading button is busy and disabled, but keeps its focus and its label", async () => {
  let clicks = 0;
  const view = render(
    <Button loading onClick={() => clicks++}>
      Send answer
    </Button>,
  );
  const button = view.getByRole("button", { name: "Send answer" }) as HTMLButtonElement;
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.equal(button.hasAttribute("data-loading"), true);
  assert.equal(button.getAttribute("aria-disabled"), "true");
  assert.equal(button.hasAttribute("data-disabled"), true);
  // Disabled without the native attribute, so it stays in the tab order and keeps focus.
  assert.equal(button.disabled, false);
  assert.notEqual(button.tabIndex, -1);
  act(() => button.focus());
  assert.equal(dom.window.document.activeElement, button);
  fireEvent.click(button);
  fireEvent.keyDown(button, { key: "Enter" });
  fireEvent.keyUp(button, { key: " " });
  assert.equal(clicks, 0, "clicks, Enter and Space do nothing while loading");
  assert.equal(dom.window.document.activeElement, button);
  assert.equal(button.querySelector(LABEL)?.textContent, "Send answer");
});

test("a loading button draws Rail under its label, hidden from assistive technology", () => {
  const view = render(<Button loading>Publish version 4</Button>);
  const button = view.getByRole("button");
  const label = button.querySelector(LABEL);
  const rail = button.querySelector(RAIL);
  assert.ok(label, "the label has its own box");
  assert.ok(rail, "Rail is drawn");
  assert.equal(rail.parentElement, label, "Rail hangs off the label's box, so it sits under it");
  assert.equal(rail.getAttribute("aria-hidden"), "true");
  assert.equal(rail.textContent, "");
  assert.equal(button.textContent, "Publish version 4");
});

test("loading off and on keeps the same label element and moves focus nowhere", () => {
  let clicks = 0;
  function Demo({ loading }: { loading: boolean }) {
    return (
      <Button loading={loading} onClick={() => clicks++}>
        Stop APPROVAL-3
      </Button>
    );
  }
  const view = render(<Demo loading={false} />);
  const button = view.getByRole("button") as HTMLButtonElement;
  const label = button.querySelector(LABEL);
  assert.ok(label, "a button that takes loading keeps one label box, loading or not");
  assert.equal(button.hasAttribute("aria-busy"), false);
  assert.equal(button.hasAttribute("data-loading"), false);
  assert.equal(button.querySelector(RAIL), null);
  act(() => button.focus());
  fireEvent.click(button);
  assert.equal(clicks, 1);
  view.rerender(<Demo loading />);
  assert.equal(button.querySelector(LABEL), label, "the label is not remounted");
  assert.ok(button.querySelector(RAIL));
  assert.equal(dom.window.document.activeElement, button, "focus stays when loading starts");
  fireEvent.click(button);
  assert.equal(clicks, 1);
  view.rerender(<Demo loading={false} />);
  assert.equal(button.querySelector(RAIL), null);
  assert.equal(button.hasAttribute("data-disabled"), false);
  fireEvent.click(button);
  assert.equal(clicks, 2, "the button works again when the load ends");
});

test("a button without loading renders as before, with no label box", () => {
  const view = render(<Button>Save</Button>);
  const button = view.getByRole("button");
  assert.equal(button.querySelector(LABEL), null);
  assert.equal(button.innerHTML, "Save");
});

test("an icon button draws Rail under its icon and keeps its accessible name", () => {
  const view = render(
    <IconButton label="Refresh" loading>
      <svg data-testid="icon" />
    </IconButton>,
  );
  const button = view.getByRole("button", { name: "Refresh" });
  assert.equal(button.getAttribute("aria-busy"), "true");
  assert.ok(button.querySelector(`${LABEL} ${RAIL}`));
  assert.ok(button.querySelector(`${LABEL} [data-testid="icon"]`));
});

test("asChild with loading marks the child busy, blocks it and draws Rail inside it", () => {
  let clicks = 0;
  const view = render(
    <Button asChild loading nativeButton={false} onClick={() => clicks++}>
      <a href="/machines/approval/4">Publish version 4</a>
    </Button>,
  );
  const link = view.getByText("Publish version 4").closest("a") as HTMLAnchorElement;
  assert.equal(link.getAttribute("aria-busy"), "true");
  assert.equal(link.getAttribute("aria-disabled"), "true");
  assert.equal(link.hasAttribute("data-loading"), true);
  assert.ok(link.querySelector(`${LABEL} ${RAIL}`), "Rail is drawn inside the child");
  assert.equal(link.textContent, "Publish version 4");
  const event = new dom.window.MouseEvent("click", { bubbles: true, cancelable: true });
  link.dispatchEvent(event);
  assert.equal(clicks, 0);
  assert.equal(event.defaultPrevented, true, "the link does not navigate while loading");
});

test("the loading look: the theme's disabled look, the progress pointer, Rail's motion", () => {
  const source = readFileSync(new URL("../src/components/ui/button.tsx", import.meta.url), "utf8");
  // The default theme marks disabled on data-disabled too, which a focusable disabled button carries.
  assert.match(source, /data-disabled:opacity-50/);
  assert.match(source, /data-loading:cursor-progress/);
  // At 50% the danger button's Rail falls under 3:1 against its tinted ground, so it fades less.
  assert.match(source, /destructive:\s*"[^"]*data-loading:data-disabled:opacity-75/);
  const css = readFileSync(new URL("../src/components/basic.css", import.meta.url), "utf8");
  assert.match(css, /\[data-slot="button-loading-rail"\][^}]*background: currentColor/);
  assert.match(css, /@keyframes fux-button-rail\b/);
  assert.match(css, /@keyframes fux-button-rail-rtl\b/);
  assert.match(css, /animation: fux-button-rail var\(--fux-button-rail-duration, 2\.4s\)/);
  // Under reduced motion Rail holds still under the first two thirds of the label.
  assert.match(
    css,
    /prefers-reduced-motion: reduce\)[\s\S]*\[data-slot="button-loading-rail"\][^}]*animation: none/,
  );
  assert.match(css, /clip-path: inset\(0 33\.333% 0 0\)/);
});
