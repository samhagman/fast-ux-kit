import { browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Clipboard } from "../src/components/index.js";

const copied: string[] = [];
let refuse = false;
Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: {
    writeText: async (text: string) => {
      if (refuse) throw new Error("Clipboard permission denied");
      copied.push(text);
    },
  },
});
afterEach(async () => {
  refuse = false;
  await act(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

test("accessibleLabel names a labelled button apart from its visible text", () => {
  const view = render(
    <>
      <Clipboard value="<svg/>" label="Copy SVG" accessibleLabel="Copy SVG: wordmark, light" />
      <Clipboard value="<svg/>" label="Copy SVG" accessibleLabel="Copy SVG: wordmark, dark" />
    </>,
  );
  const buttons = view.getAllByRole("button");
  assert.deepEqual(
    buttons.map((b) => b.getAttribute("aria-label")),
    ["Copy SVG: wordmark, light", "Copy SVG: wordmark, dark"],
  );
  // the visible text stays the short label
  assert.equal(buttons[0]!.textContent, "Copy SVG");
});

test("without accessibleLabel a labelled button is named by its text, as before", () => {
  const view = render(<Clipboard value="x" label="Copy link" />);
  assert.equal(view.getByRole("button").getAttribute("aria-label"), null);
  assert.ok(view.getByRole("button", { name: "Copy link" }));
});

test("a refused copy shows failedLabel and selects the fallback element", async () => {
  refuse = true;
  const errors: string[] = [];
  function Snippet() {
    const pre = React.useRef<HTMLPreElement>(null);
    return (
      <>
        <pre ref={pre}>{"<svg viewBox='0 0 10 10'/>"}</pre>
        <Clipboard
          value="<svg viewBox='0 0 10 10'/>"
          label="Copy SVG"
          failedLabel="The SVG is selected: press Ctrl C or ⌘C."
          fallback={() => pre.current}
          onError={(e) => errors.push(e.message)}
        />
      </>
    );
  }
  const view = render(<Snippet />);
  fireEvent.click(view.getByRole("button", { name: "Copy SVG" }));
  await waitFor(() =>
    assert.equal(view.getByRole("status").textContent, "The SVG is selected: press Ctrl C or ⌘C."),
  );
  assert.equal(document.getSelection()?.toString(), "<svg viewBox='0 0 10 10'/>");
  assert.deepEqual(errors, ["Clipboard permission denied"]);
});

test("a refused copy without failedLabel still says Copy failed", async () => {
  refuse = true;
  const view = render(<Clipboard value="x" label="Copy link" />);
  fireEvent.click(view.getByRole("button", { name: "Copy link" }));
  await waitFor(() => assert.equal(view.getByRole("status").textContent, "Copy failed"));
});
