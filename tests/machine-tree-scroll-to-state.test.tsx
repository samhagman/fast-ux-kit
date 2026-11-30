import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import "./components-dom.js";
import { machineTreeRowId, type MachineDocument } from "../src/core/index.js";
const { act, cleanup, render } = await import("@testing-library/react");
const { MachineTree } = await import("../src/machine-tree/index.js");
const { TooltipProvider } = await import("../src/components/ui/tooltip.js");

/*
 * `scrollToState`: the host names a state (or several, for "the first of these") and the tree
 * scrolls its own canvas so that state sits a small margin below the top, opening folded
 * ancestors first. It never scrolls the page, moves focus or selects, and the same value on a
 * re-render does not scroll again.
 */
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: (media: string) => ({
    media,
    matches: media === "(hover: hover)",
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }),
});
Object.defineProperty(window.Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
});

/*
 * jsdom has no layout. A small stand-in: the canvas is a 400 × 200 box at y = 100, and every state
 * face in it is a 40px-tall card, one per ROW px in document order, moved up by the canvas's
 * scroll (and down by `shift`, to stand in for a layout that is still settling).
 */
const ROW = 60;
const MARGIN = 16;
let shift = 0;
const rect = (x: number, y: number, width: number, height: number) =>
  ({
    x,
    y,
    left: x,
    top: y,
    width,
    height,
    right: x + width,
    bottom: y + height,
    toJSON() {},
  }) as DOMRect;
Object.defineProperty(window.HTMLElement.prototype, "getBoundingClientRect", {
  configurable: true,
  value(this: HTMLElement) {
    const canvas = this.closest<HTMLElement>("[data-mt-canvas]");
    if (this === canvas) return rect(0, 100, 400, 200);
    if (canvas && this.hasAttribute("data-mt-face")) {
      const index = [...canvas.querySelectorAll("[data-mt-face]")].indexOf(this);
      return rect(24 - canvas.scrollLeft, 100 + shift + index * ROW - canvas.scrollTop, 200, 40);
    }
    return rect(0, 0, 0, 0);
  },
});

/* Resize observers the test can fire, to stand in for a layout that settles after the first paint. */
const observers = new Set<{ fire: () => void }>();
class RecordingResizeObserver {
  readonly entry: { fire: () => void };
  constructor(callback: ResizeObserverCallback) {
    this.entry = { fire: () => callback([], this as unknown as ResizeObserver) };
  }
  observe() {
    observers.add(this.entry);
  }
  unobserve() {}
  disconnect() {
    observers.delete(this.entry);
  }
}
Object.defineProperty(globalThis, "ResizeObserver", {
  configurable: true,
  value: RecordingResizeObserver,
});
Object.defineProperty(window, "ResizeObserver", {
  configurable: true,
  value: RecordingResizeObserver,
});

/*
 * Anything that would scroll the page or an outer scroller. A scroll of the page to where it
 * already is is not a move: Motion puts the page back that way after measuring a fold's height.
 */
let pageScrolls = 0;
let scrollIntoViews = 0;
for (const key of ["scrollTo", "scroll"] as const)
  Object.defineProperty(window, key, {
    configurable: true,
    value: (x?: number | ScrollToOptions, y?: number) => {
      const to = typeof x === "number" ? { left: x, top: y } : (x ?? {});
      if (
        (to.left ?? window.scrollX) !== window.scrollX ||
        (to.top ?? window.scrollY) !== window.scrollY
      )
        pageScrolls++;
    },
  });
Object.defineProperty(window, "scrollBy", { configurable: true, value: () => void pageScrolls++ });
Object.defineProperty(window.HTMLElement.prototype, "scrollIntoView", {
  configurable: true,
  value: () => void scrollIntoViews++,
});

const frame = () => new Promise((resolve) => setTimeout(resolve, 20));
beforeEach(() => {
  shift = 0;
  pageScrolls = 0;
  scrollIntoViews = 0;
});
afterEach(() => cleanup());

const MACHINE = "vendor-onboarding";
const v2: MachineDocument = {
  version: 1,
  rootId: MACHINE,
  machines: [
    {
      id: MACHINE,
      label: "Vendor onboarding",
      initialId: "intake",
      nodes: [
        { id: "intake", label: "Intake", kind: "atomic" },
        { id: "routing", label: "Routing", kind: "atomic" },
        { id: "reviews", label: "Reviews", kind: "parallel" },
        { id: "securityReview", label: "Security review", kind: "atomic", parentId: "reviews" },
        { id: "financeReview", label: "Finance review", kind: "atomic", parentId: "reviews" },
        { id: "approved", label: "Approved", kind: "final" },
        { id: "rejected", label: "Rejected", kind: "final" },
      ],
      transitions: [
        { id: "submit", sourceId: "intake", targetId: "routing", event: "SUBMIT" },
        { id: "route", sourceId: "routing", targetId: "reviews", event: "ROUTE" },
        { id: "approve", sourceId: "reviews", targetId: "approved", event: "APPROVE" },
        { id: "reject", sourceId: "reviews", targetId: "rejected", event: "REJECT" },
      ],
    },
  ],
};
const state = (id: string) => machineTreeRowId("node", MACHINE, id);

function tree(props: Record<string, unknown> = {}) {
  return (
    <TooltipProvider>
      {/* An outer scroller around the tree: it must never move. */}
      <div data-outer style={{ height: 300, overflow: "auto" }}>
        <MachineTree document={v2} className="h-[300px]" {...props} />
      </div>
    </TooltipProvider>
  );
}
const canvasOf = (root: ParentNode) => root.querySelector<HTMLElement>("[data-mt-canvas]")!;
const item = (root: ParentNode, id: string) =>
  root.querySelector<HTMLElement>(`[data-mt-item][data-row-id='${CSS.escape(state(id))}']`);
const face = (root: ParentNode, id: string) =>
  item(root, id)!.querySelector<HTMLElement>(":scope > [data-mt-face]")!;
/** Where a state's face sits in the canvas's content (its offset from the content's top). */
const offsetOf = (root: ParentNode, id: string) =>
  shift + [...canvasOf(root).querySelectorAll("[data-mt-face]")].indexOf(face(root, id)) * ROW;
/** The scroll that puts a state's face MARGIN px below the canvas's top. */
const scrolledTo = (root: ParentNode, id: string) => offsetOf(root, id) - MARGIN;

test("scrollToState: the tree's own canvas scrolls the state to just below its top, and nothing else moves", async () => {
  const selections: unknown[] = [];
  const view = render(
    tree({ scrollToState: "rejected", onSelectedChange: (id: unknown) => selections.push(id) }),
  );
  await act(frame);
  const root = view.container;
  const canvas = canvasOf(root);
  assert.ok(scrolledTo(root, "rejected") > 0, "the state is below the fold to start with");
  assert.equal(canvas.scrollTop, scrolledTo(root, "rejected"));
  assert.equal(canvas.scrollLeft, 0, "a state already in view sideways is left there");
  // Not the page, not an outer scroller, not through scrollIntoView (which scrolls every ancestor).
  assert.equal(root.querySelector<HTMLElement>("[data-outer]")!.scrollTop, 0);
  assert.equal(pageScrolls, 0);
  assert.equal(scrollIntoViews, 0);
  // No focus, no selection.
  assert.equal(document.activeElement, document.body);
  assert.deepEqual(selections, []);
  assert.equal(root.querySelectorAll("[aria-selected=true]").length, 0);
});

test("scrollToState: a state inside a folded container opens it first", async () => {
  const folds: ReadonlySet<string>[] = [];
  const view = render(
    tree({
      scrollToState: "financeReview",
      defaultCollapsedIds: [state("reviews")],
      onCollapsedChange: (ids: ReadonlySet<string>) => folds.push(ids),
    }),
  );
  await act(frame);
  const root = view.container;
  assert.ok(item(root, "financeReview"), "the state is drawn");
  assert.equal(folds.length, 1);
  assert.equal(folds[0]!.has(state("reviews")), false, "its container is open");
  assert.equal(canvasOf(root).scrollTop, scrolledTo(root, "financeReview"));
});

test("scrollToState: the same value does not scroll again; a new one does", async () => {
  const view = render(tree({ scrollToState: "rejected" }));
  await act(frame);
  const root = view.container;
  const canvas = canvasOf(root);
  assert.equal(canvas.scrollTop, scrolledTo(root, "rejected"));
  // The user scrolls back up; the host re-renders with the same value (a fresh array, even).
  canvas.dispatchEvent(new window.WheelEvent("wheel", { bubbles: true }));
  canvas.scrollTop = 0;
  view.rerender(tree({ scrollToState: "rejected", label: "Version 2" }));
  await act(frame);
  view.rerender(tree({ scrollToState: ["rejected"], label: "Version 2" }));
  await act(frame);
  assert.equal(canvas.scrollTop, 0, "the user's scroll is left alone");
  view.rerender(tree({ scrollToState: "approved", label: "Version 2" }));
  await act(frame);
  assert.equal(canvas.scrollTop, scrolledTo(root, "approved"));
  view.rerender(tree({ scrollToState: "rejected", label: "Version 2" }));
  await act(frame);
  assert.equal(canvas.scrollTop, scrolledTo(root, "rejected"));
});

test("scrollToState: given several states, the first of them in the tree's reading order", async () => {
  const view = render(tree({ scrollToState: ["rejected", "nope", "financeReview", "approved"] }));
  await act(frame);
  const root = view.container;
  assert.ok(offsetOf(root, "financeReview") < offsetOf(root, "approved"));
  assert.equal(canvasOf(root).scrollTop, scrolledTo(root, "financeReview"));
});

test("scrollToState: unknown ids, an empty list or no prop do nothing", async () => {
  for (const scrollToState of ["ghost", [], ["ghost", "alsoGhost"], undefined]) {
    const folds: unknown[] = [];
    const view = render(
      tree({
        scrollToState,
        defaultCollapsedIds: [state("reviews")],
        onCollapsedChange: (ids: unknown) => folds.push(ids),
      }),
    );
    await act(frame);
    assert.equal(canvasOf(view.container).scrollTop, 0, JSON.stringify(scrollToState));
    assert.deepEqual(folds, []);
    assert.equal(pageScrolls + scrollIntoViews, 0);
    cleanup();
  }
});

test("scrollToState: chrome=none opens the folds but never scrolls its box (the picture fits it)", async () => {
  const view = render(
    tree({
      chrome: "none",
      scrollToState: "financeReview",
      defaultCollapsedIds: [state("reviews")],
    }),
  );
  await act(frame);
  const root = view.container;
  assert.ok(item(root, "financeReview"), "the state is drawn");
  assert.equal(canvasOf(root).scrollTop, 0);
  assert.equal(pageScrolls + scrollIntoViews, 0);
});

test("scrollToState: it holds the state in place while the layout settles, until the user scrolls", async () => {
  const view = render(tree({ scrollToState: "rejected" }));
  await act(frame);
  const root = view.container;
  const canvas = canvasOf(root);
  assert.equal(canvas.scrollTop, scrolledTo(root, "rejected"));
  // Something above it grows (a fold opening, a web font, the canvas switching layout).
  shift = 90;
  for (const observer of [...observers]) observer.fire();
  assert.equal(canvas.scrollTop, scrolledTo(root, "rejected"), "it follows the state");
  // A fold's open animation moves it with no resize to observe: the next frame catches it.
  shift = 130;
  await act(frame);
  assert.equal(canvas.scrollTop, scrolledTo(root, "rejected"), "and follows it frame by frame");
  // Once the user scrolls, the tree stops: it never fights them.
  canvas.dispatchEvent(new window.WheelEvent("wheel", { bubbles: true }));
  const theirs = canvas.scrollTop;
  shift = 200;
  for (const observer of [...observers]) observer.fire();
  await act(frame);
  assert.equal(canvas.scrollTop, theirs);
});
