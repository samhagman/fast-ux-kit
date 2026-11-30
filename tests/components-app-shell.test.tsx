import { dom, browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { afterEach } from "node:test";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { AppShell, componentManifest } from "../src/components/index.js";

const { hydrateRoot } = await import("react-dom/client");

Object.defineProperty(globalThis, "AbortController", {
  configurable: true,
  value: dom.window.AbortController,
});
Object.defineProperty(dom.window.Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
});

/**
 * jsdom has no layout. Each test says how wide the shell is; the shell reads its own box and the
 * probe the stylesheet sizes (1px at or above `collapseBelow`, 0 below it), and listens for
 * resizes through ResizeObserver.
 */
let shellWidth = 0;
let threshold = 768;
const observers = new Set<() => void>();
class ResizeObserverSpy {
  private readonly notify: () => void;
  constructor(callback: ResizeObserverCallback) {
    this.notify = () => callback([], this as unknown as ResizeObserver);
  }
  observe() {
    observers.add(this.notify);
  }
  unobserve() {}
  disconnect() {
    observers.delete(this.notify);
  }
}
const stubbed = globalThis.ResizeObserver;
Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  value: ResizeObserverSpy,
});
const measure = dom.window.HTMLElement.prototype.getBoundingClientRect;
dom.window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
  const width = this.classList.contains("fux-app-shell")
    ? shellWidth
    : this.classList.contains("fux-app-shell-probe")
      ? shellWidth >= threshold
        ? 1
        : 0
      : 0;
  return { ...measure.call(this), width, right: width } as DOMRect;
};
async function resize(width: number) {
  shellWidth = width;
  await act(async () => {
    for (const notify of [...observers]) notify();
  });
}

afterEach(async () => {
  await act(async () => {
    cleanup();
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  shellWidth = 0;
  threshold = 768;
  assert.deepEqual(browserErrors.splice(0), []);
});
test.after(() => {
  Object.defineProperty(globalThis, "ResizeObserver", { configurable: true, value: stubbed });
  dom.window.HTMLElement.prototype.getBoundingClientRect = measure;
});

function Console(props: Partial<React.ComponentProps<typeof AppShell>>) {
  return (
    <AppShell {...props}>
      <AppShell.Sidebar aria-label="Workspace">
        <nav aria-label="Main">
          <a href="#instances">Instances</a>
          <a href="#machines">Machines</a>
          <button type="button">Switch workspace</button>
        </nav>
      </AppShell.Sidebar>
      <AppShell.Header>
        <span>Instances</span>
      </AppShell.Header>
      <AppShell.Main>
        <p>12 instances</p>
      </AppShell.Main>
    </AppShell>
  );
}
const menuButton = (name = "Open navigation") =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);

test("AppShell is in the catalog as a Layout family with its parts", () => {
  const entry = componentManifest.find((candidate) => candidate.name === "AppShell");
  assert.ok(entry, "listed in the manifest");
  assert.equal(entry.category, "Layout");
  assert.equal(entry.layer, "family");
  assert.deepEqual(entry.parts, [
    "AppShell",
    "AppShell.Sidebar",
    "AppShell.Header",
    "AppShell.Main",
  ]);
});

test("wide: a sidebar, a header and a main landmark, with the sizes as custom properties", async () => {
  shellWidth = 1200;
  const view = render(<Console sidebarWidth={220} collapseBelow="40rem" className="mine" />);
  await resize(1200);
  const shell = view.container.querySelector<HTMLElement>(".fux-app-shell")!;
  assert.ok(shell.classList.contains("mine"));
  assert.equal(shell.getAttribute("data-collapsed"), "false");
  assert.equal(shell.style.getPropertyValue("--fux-app-shell-sidebar"), "220px");
  assert.equal(shell.style.getPropertyValue("--fux-app-shell-collapse-below"), "40rem");
  const sidebar = view.getByRole("complementary", { name: "Workspace" });
  assert.equal(sidebar.tagName, "ASIDE");
  assert.ok(sidebar.classList.contains("fux-app-shell-sidebar"));
  assert.equal(sidebar.parentElement, shell, "the sidebar is in the page, not in an overlay");
  assert.ok(view.getByRole("banner").classList.contains("fux-app-shell-header"));
  const main = view.getByRole("main");
  assert.ok(main.classList.contains("fux-app-shell-main"));
  assert.equal(main.getAttribute("tabindex"), null, "main takes no forced tab stop");
  // The menu button is for the collapsed shell only: when wide it is neither shown nor reachable.
  assert.equal(view.queryByRole("button", { name: "Open navigation" }), null);
  assert.equal(document.querySelector('[data-slot="drawer-content"]'), null);
});

test("without sizes the defaults come from the stylesheet", () => {
  const view = render(<Console />);
  const shell = view.container.querySelector<HTMLElement>(".fux-app-shell")!;
  assert.equal(shell.style.getPropertyValue("--fux-app-shell-sidebar"), "");
  assert.equal(shell.style.getPropertyValue("--fux-app-shell-collapse-below"), "");
  // Not measured (no layout here, or a hidden shell): the wide markup, and no collapsed state.
  assert.equal(shell.getAttribute("data-collapsed"), null);
  assert.ok(view.getByRole("complementary", { name: "Workspace" }));
});

test("parts render as the element asked for, so a mock-up adds no second main landmark", () => {
  const view = render(
    <AppShell>
      <AppShell.Sidebar as="nav" aria-label="Sections" id="side" />
      <AppShell.Header data-part="head" />
      <AppShell.Main as="div" id="content" />
    </AppShell>,
  );
  assert.equal(view.container.querySelector("#side")!.tagName, "NAV");
  assert.equal(view.container.querySelector("#content")!.tagName, "DIV");
  assert.equal(view.queryByRole("main"), null);
  assert.equal(view.container.querySelector('[data-part="head"]')!.tagName, "HEADER");
});

test("a part outside AppShell says so", () => {
  const error = console.error;
  console.error = () => {};
  try {
    assert.throws(() => render(<AppShell.Header />), /inside AppShell/);
  } finally {
    console.error = error;
    browserErrors.splice(0);
  }
});

test("narrow: the sidebar leaves the page and a menu button opens it in a drawer", async () => {
  shellWidth = 390;
  const changes: boolean[] = [];
  const view = render(<Console onOpenChange={(open) => changes.push(open)} />);
  await resize(390);
  const shell = view.container.querySelector<HTMLElement>(".fux-app-shell")!;
  assert.equal(shell.getAttribute("data-collapsed"), "true");
  assert.equal(view.queryByRole("complementary"), null, "the inline sidebar is not exposed");
  assert.equal(view.container.querySelector(".fux-app-shell-sidebar"), null);
  const button = menuButton()!;
  assert.ok(button, "the menu button is in the header");
  assert.equal(button.closest("header"), view.getByRole("banner"));
  assert.equal(view.getByRole("banner").firstElementChild, button.closest(".fux-app-shell-menu"));
  assert.equal(button.getAttribute("aria-expanded"), "false");
  assert.equal(button.getAttribute("aria-haspopup"), "dialog");

  await act(async () => fireEvent.click(button));
  const drawer = await waitFor(() => {
    const found = document.querySelector<HTMLElement>('[data-slot="drawer-content"]');
    assert.ok(found, "the drawer is open");
    return found;
  });
  assert.deepEqual(changes, [true]);
  assert.equal(button.getAttribute("aria-expanded"), "true");
  assert.equal(drawer.getAttribute("data-direction"), "left");
  assert.equal(drawer.getAttribute("role"), "dialog");
  assert.equal(
    document.getElementById(drawer.getAttribute("aria-labelledby")!)?.textContent,
    "Navigation",
    "the drawer is named by navLabel",
  );
  const sidebar = drawer.querySelector<HTMLElement>(".fux-app-shell-sidebar")!;
  assert.equal(sidebar.tagName, "ASIDE");
  assert.equal(sidebar.getAttribute("aria-label"), "Workspace");
  assert.ok(sidebar.hasAttribute("data-drawer"));
  assert.ok(sidebar.querySelector('a[href="#instances"]'), "the same navigation, in the drawer");
  assert.ok(drawer.querySelector('button[aria-label="Close navigation"]'));

  // A control that is not a link leaves the drawer open; a link closes it.
  await act(async () => fireEvent.click(sidebar.querySelector("button")!));
  assert.deepEqual(changes, [true]);
  await act(async () => fireEvent.click(sidebar.querySelector('a[href="#machines"]')!));
  assert.deepEqual(changes, [true, false]);
  await waitFor(() => assert.equal(button.getAttribute("aria-expanded"), "false"));
});

test("the labels are props, and the close button closes the drawer", async () => {
  shellWidth = 390;
  render(<Console navLabel="Console" menuLabel="Menu" closeLabel="Close menu" defaultOpen />);
  await resize(390);
  const drawer = await waitFor(() => {
    const found = document.querySelector<HTMLElement>('[data-slot="drawer-content"]');
    assert.ok(found, "defaultOpen opens the drawer once the shell is collapsed");
    return found;
  });
  assert.equal(
    document.getElementById(drawer.getAttribute("aria-labelledby")!)?.textContent,
    "Console",
  );
  assert.equal(menuButton("Menu")!.getAttribute("aria-expanded"), "true");
  await act(async () => fireEvent.click(drawer.querySelector('button[aria-label="Close menu"]')!));
  await waitFor(() => assert.equal(menuButton("Menu")!.getAttribute("aria-expanded"), "false"));
});

test("widening past collapseBelow closes the drawer and puts the sidebar back", async () => {
  shellWidth = 390;
  const changes: boolean[] = [];
  const view = render(<Console onOpenChange={(open) => changes.push(open)} />);
  await resize(390);
  await act(async () => fireEvent.click(menuButton()!));
  await waitFor(() => assert.ok(document.querySelector('[data-slot="drawer-content"]')));
  await resize(1024);
  assert.deepEqual(changes, [true, false]);
  const shell = view.container.querySelector<HTMLElement>(".fux-app-shell")!;
  assert.equal(shell.getAttribute("data-collapsed"), "false");
  assert.equal(view.getByRole("complementary", { name: "Workspace" }).parentElement, shell);
  assert.equal(view.queryByRole("button", { name: "Open navigation" }), null);
  await waitFor(() => assert.equal(document.querySelector('[data-slot="drawer-content"]'), null));
});

test("a controlled shell proposes changes and follows `open`", async () => {
  shellWidth = 390;
  const changes: boolean[] = [];
  const view = render(<Console open={false} onOpenChange={(open) => changes.push(open)} />);
  await resize(390);
  await act(async () => fireEvent.click(menuButton()!));
  assert.deepEqual(changes, [true]);
  assert.equal(document.querySelector('[data-slot="drawer-content"]'), null, "not echoed back");
  view.rerender(<Console open onOpenChange={(open) => changes.push(open)} />);
  await waitFor(() => assert.ok(document.querySelector('[data-slot="drawer-content"]')));
});

test("in right-to-left text the drawer comes from the right", async () => {
  shellWidth = 390;
  // jsdom computes no direction from an ancestor's attribute.
  const computed = globalThis.getComputedStyle;
  const patched = (element: Element, pseudo?: string | null) => {
    const style = computed(element, pseudo);
    return element.closest('[dir="rtl"]')
      ? new Proxy(style, {
          get: (target, key) => (key === "direction" ? "rtl" : Reflect.get(target, key, target)),
        })
      : style;
  };
  Object.defineProperty(globalThis, "getComputedStyle", { configurable: true, value: patched });
  try {
    render(
      <div dir="rtl">
        <Console defaultOpen />
      </div>,
    );
    await resize(390);
    const drawer = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-slot="drawer-content"]');
      assert.ok(found);
      return found;
    });
    assert.equal(drawer.getAttribute("data-direction"), "right");
  } finally {
    Object.defineProperty(globalThis, "getComputedStyle", { configurable: true, value: computed });
  }
});

test("server markup is the wide layout and hydrates without a mismatch", async () => {
  const tree = <Console sidebarWidth="14rem" />;
  const html = renderToString(tree);
  assert.equal(renderToString(tree), html, "stable server output");
  assert.match(html, /<aside[^>]*class="fux-app-shell-sidebar"/);
  assert.match(html, /style="--fux-app-shell-sidebar:14rem"/);
  assert.doesNotMatch(html, /data-collapsed/);
  // The menu button is in the markup so a narrow page shows it before any script runs.
  assert.match(html, /aria-label="Open navigation"/);
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.append(host);
  const server = host.innerHTML;
  const errors: unknown[] = [];
  let root: ReturnType<typeof hydrateRoot> | undefined;
  try {
    await act(async () => {
      root = hydrateRoot(host, tree, { onRecoverableError: (error) => errors.push(error) });
    });
    assert.deepEqual(errors, [], "no hydration mismatch");
    assert.equal(host.innerHTML, server, "hydration changes nothing while unmeasured");
  } finally {
    await act(async () => root?.unmount());
    host.remove();
  }
});

const css = readFileSync(new URL("../src/components/catalog.css", import.meta.url), "utf8");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map((match) => ({
    selector: match[1]!.replace(/\/\*[\s\S]*?\*\//g, "").trim(),
    body: match[2]!.replace(/\/\*[\s\S]*?\*\//g, ""),
  }))
  .filter((rule) => /fux-app-shell/.test(rule.selector));
const body = (selector: string) => {
  const found = rules.filter((rule) => rule.selector === selector);
  assert.equal(found.length, 1, `one rule for ${selector}`);
  return found[0]!.body;
};

test("AppShell CSS: it fills its parent, collapses by its own width and scrolls its parts", () => {
  const shell = body(".fux-app-shell");
  assert.match(shell, /--fux-app-shell-sidebar:\s*15rem/);
  assert.match(shell, /--fux-app-shell-collapse-below:\s*48rem/);
  assert.match(shell, /block-size:\s*100%/);
  assert.match(shell, /min-block-size:\s*0/);
  assert.match(shell, /container-type:\s*inline-size/);
  assert.match(shell, /display:\s*grid/);
  // The sidebar, the probe and the rule beside the sidebar all vanish below collapseBelow of the
  // shell's own width (cqi), with no viewport media query, so the server markup needs no script.
  for (const selector of [
    ".fux-app-shell-sidebar",
    ".fux-app-shell-probe",
    ".fux-app-shell-header,\n.fux-app-shell-main",
  ])
    assert.match(
      body(selector),
      /clamp\(\s*0px,\s*calc\(\(100cqi - var\(--fux-app-shell-collapse-below\) \+ 1px\) \* 9999\)/,
      selector,
    );
  assert.match(body(".fux-app-shell-sidebar"), /var\(--fux-app-shell-sidebar\)/);
  assert.match(body(".fux-app-shell-sidebar"), /overflow-y:\s*auto/);
  assert.match(body(".fux-app-shell-main"), /overflow:\s*auto/);
  assert.match(body(".fux-app-shell-header"), /border-block-end:\s*1px solid var\(--border\)/);
  // The menu button's slot is the reverse: no room at or above collapseBelow.
  assert.match(
    body(".fux-app-shell-menu"),
    /clamp\(\s*0px,\s*calc\(\(var\(--fux-app-shell-collapse-below\) - 100cqi\) \* 9999\)/,
  );
  assert.doesNotMatch(
    css.slice(css.indexOf(".fux-app-shell")),
    /@media[^{]*width/,
    "no viewport query",
  );
});

const literalColor =
  /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(white|black)\b/i;
const physicalSide =
  /\b(margin|padding|border)-(left|right|top|bottom)\b|\b(left|right|top|bottom)\s*:|text-align:\s*(left|right)|border-(top|bottom)-(left|right)-radius/;

test("the AppShell rules use theme tokens for colour and logical sides only", () => {
  assert.ok(rules.length >= 8);
  for (const rule of rules) {
    assert.doesNotMatch(rule.body, literalColor, `${rule.selector} uses tokens only`);
    assert.doesNotMatch(rule.body, physicalSide, `${rule.selector} uses logical sides`);
  }
});
