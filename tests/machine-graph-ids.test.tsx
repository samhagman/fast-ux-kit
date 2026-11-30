import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import "./components-dom.js";
import type { MachineDocument } from "../src/core/index.js";
const { act, cleanup, render } = await import("@testing-library/react");
const { MachineGraphView } = await import("../src/machine-graph/index.js");
const { MachineTree } = await import("../src/machine-tree/index.js");
const { TooltipProvider } = await import("../src/components/ui/tooltip.js");

/*
 * Two views on one page. Every element id a view renders is its own: no id appears twice in the
 * document, and every reference a view makes (`aria-describedby`, `aria-labelledby`,
 * `aria-controls`, a marker's or pattern's `url(#…)`) points at an element inside that same view,
 * so the second view never borrows the first one's descriptions, arrowheads or dot grid.
 */
Object.defineProperty(window.Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
});
const realRect = window.HTMLElement.prototype.getBoundingClientRect;
Object.defineProperty(window.HTMLElement.prototype, "getBoundingClientRect", {
  configurable: true,
  value(this: HTMLElement) {
    if (this.getAttribute("data-slot") !== "machine-graph") return realRect.call(this);
    return { x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720 };
  },
});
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
const settle = async (times = 12) => {
  for (let i = 0; i < times; i++) await act(() => new Promise((done) => setTimeout(done, 25)));
};
afterEach(() => cleanup());

// An approval: a draft is submitted, role:owner approves or it expires.
const doc: MachineDocument = {
  version: 1,
  rootId: "approval",
  machines: [
    {
      id: "approval",
      label: "approval@3",
      initialId: "draft",
      nodes: [
        { id: "draft", label: "Draft", kind: "atomic" },
        { id: "review", label: "Owner reviews", kind: "atomic" },
        { id: "approved", label: "Approved", kind: "final" },
        { id: "expired", label: "Expired", kind: "final" },
      ],
      transitions: [
        { id: "t1", sourceId: "draft", targetId: "review", event: "SUBMIT" },
        { id: "t2", sourceId: "review", targetId: "approved", event: "APPROVE" },
        { id: "t3", sourceId: "review", targetId: "expired", event: "EXPIRE" },
      ],
    },
  ],
};

/** Ids that appear more than once in the document, with their counts. */
function repeats(root: ParentNode) {
  const counts = new Map<string, number>();
  for (const element of root.querySelectorAll("[id]"))
    counts.set(element.id, (counts.get(element.id) ?? 0) + 1);
  return Object.fromEntries([...counts].filter(([, n]) => n > 1));
}

const IDREF = ["aria-describedby", "aria-labelledby", "aria-controls", "aria-activedescendant"];
const URL_REF = ["marker-start", "marker-end", "marker-mid", "fill", "stroke", "mask", "clip-path"];

/** References from inside `view` whose target is missing or lives outside `view`. */
function strayReferences(view: Element) {
  const stray: string[] = [];
  const owned = (id: string) => {
    const target = view.ownerDocument.getElementById(id);
    return !!target && view.contains(target);
  };
  for (const element of [view, ...view.querySelectorAll("*")]) {
    for (const name of IDREF)
      for (const id of element.getAttribute(name)?.split(/\s+/).filter(Boolean) ?? [])
        if (!owned(id)) stray.push(`${name}=${id}`);
    for (const name of URL_REF) {
      const match = /url\(['"]?#([^'")]+)['"]?\)/.exec(element.getAttribute(name) ?? "");
      if (match && !owned(match[1]!)) stray.push(`${name}=${match[1]}`);
    }
  }
  return stray;
}

for (const [name, props] of [
  ["full", {}],
  ["chromeless", { chrome: "none" }],
] as const)
  test(`two ${name} Machine Graphs on one page share no element id`, async () => {
    const page = render(
      <TooltipProvider>
        <MachineGraphView defaultDocument={doc} layoutWorker={{ enabled: false }} {...props} />
        <MachineGraphView defaultDocument={doc} layoutWorker={{ enabled: false }} {...props} />
      </TooltipProvider>,
    );
    await settle();
    const views = [...page.container.querySelectorAll('[data-slot="machine-graph"]')];
    assert.equal(views.length, 2);
    // Each view has its own arrowheads and its states point at descriptions, so the checks below
    // are not vacuous. (jsdom measures nothing, so React Flow draws no edge here: the browser check,
    // scripts/test-machine-presentation-browser.mjs, follows each drawn arrow to its own marker.)
    for (const view of views) {
      assert.equal(view.querySelectorAll("marker[id]").length, 2, "each view defines its arrows");
      assert.ok(view.querySelector(".react-flow__node[aria-describedby]"), "states are described");
    }
    assert.deepEqual(repeats(document), {});
    for (const view of views) assert.deepEqual(strayReferences(view), []);
  });

test("two Machine Trees on one page share no element id", async () => {
  const page = render(
    <TooltipProvider>
      <MachineTree document={doc} />
      <MachineTree document={doc} />
    </TooltipProvider>,
  );
  await settle(4);
  const views = [...page.container.querySelectorAll('[data-slot="machine-tree"]')];
  assert.equal(views.length, 2);
  assert.deepEqual(repeats(document), {});
  for (const view of views) assert.deepEqual(strayReferences(view), []);
});
