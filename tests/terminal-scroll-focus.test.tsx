import { browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, render } from "@testing-library/react";
import { Terminal } from "../src/editorial/index.js";

/* jsdom lays nothing out: a transcript "overflows" when its pre reports a wider scroll than client width */
let wide = false;
const proto = window.HTMLElement.prototype;
Object.defineProperty(proto, "scrollWidth", {
  configurable: true,
  get(this: HTMLElement) {
    return wide && this.tagName === "PRE" ? 900 : 300;
  },
});
Object.defineProperty(proto, "clientWidth", { configurable: true, get: () => 300 });

afterEach(async () => {
  wide = false;
  await act(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

const transcript =
  '$ npx durastate start approval --key APPROVAL-1 --input \'{"title":"Q3 budget"}\'\nStarted.';

test("a transcript that scrolls sideways is a named tab stop", () => {
  wide = true;
  const view = render(<Terminal title="zsh">{transcript}</Terminal>);
  const pre = view.container.querySelector("pre")!;
  assert.equal(pre.getAttribute("tabindex"), "0");
  assert.equal(pre.getAttribute("role"), "region");
  assert.equal(pre.getAttribute("aria-label"), "zsh");
});

test("an untitled transcript that scrolls is named Terminal", () => {
  wide = true;
  const view = render(<Terminal>{transcript}</Terminal>);
  assert.equal(view.container.querySelector("pre")!.getAttribute("aria-label"), "Terminal");
});

test("a transcript that fits adds nothing to the tab order", () => {
  const view = render(<Terminal title="zsh">{transcript}</Terminal>);
  const pre = view.container.querySelector("pre")!;
  assert.equal(pre.getAttribute("tabindex"), null);
  assert.equal(pre.getAttribute("role"), null);
});

test("server markup is the fitting case", () => {
  const html = renderToStaticMarkup(<Terminal title="zsh">{transcript}</Terminal>);
  assert.doesNotMatch(html, /tabindex/i);
});
