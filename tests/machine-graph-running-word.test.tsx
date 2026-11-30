import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import "./components-dom.js";
import type {
  MachineDocument,
  MachineInspectionFrame,
  MachineInspectionSession,
} from "../src/core/index.js";
const { act, cleanup, render } = await import("@testing-library/react");
const { MachineGraphView } = await import("../src/machine-graph/index.js");
const { TooltipProvider } = await import("../src/components/ui/tooltip.js");

/*
 * The running state's word. When an inspection session marks a state active, the box says so
 * beside its name with the observation's own status ("running", "waiting"), not by colour alone;
 * its accessible name says it, and a `chrome="none"` picture's description says which state it is.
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
afterEach(cleanup);

// The README's approval machine, with a parallel check so two regions can hold the run at once.
const doc: MachineDocument = {
  version: 1,
  rootId: "approval",
  machines: [
    {
      id: "approval",
      label: "approval",
      initialId: "draft",
      nodes: [
        { id: "draft", label: "Draft", kind: "atomic" },
        { id: "review", label: "Review", kind: "atomic" },
        { id: "checks", label: "Checks", kind: "parallel" },
        { id: "policy", label: "Policy", kind: "compound", parentId: "checks", initialId: "p-run" },
        { id: "p-run", label: "Reading", kind: "atomic", parentId: "policy" },
        { id: "budget", label: "Budget", kind: "compound", parentId: "checks", initialId: "b-run" },
        { id: "b-run", label: "Counting", kind: "atomic", parentId: "budget" },
        { id: "approved", label: "Approved", kind: "final" },
      ],
      transitions: [
        { id: "t1", sourceId: "draft", targetId: "review", event: "SUBMIT" },
        { id: "t2", sourceId: "review", targetId: "checks", event: "APPROVE" },
        { id: "t3", sourceId: "checks", targetId: "approved", event: "DONE" },
      ],
    },
  ],
};

const frame = (over: Partial<MachineInspectionFrame> = {}): MachineInspectionFrame => ({
  id: "obs-1",
  actorId: "APPROVAL-1",
  machineId: "approval",
  sequence: 1,
  committed: true,
  timestamp: Date.UTC(2026, 10, 27, 9, 12),
  status: "running",
  activeIds: ["draft"],
  ...over,
});
const session = (...frames: MachineInspectionFrame[]): MachineInspectionSession => ({
  id: "approval-1",
  source: "committed",
  connection: "connected",
  frames,
});

const views = [
  ["full", {}],
  ["none", { chrome: "none" }],
] as const;

function view(props: Record<string, unknown>) {
  return (
    <TooltipProvider>
      <MachineGraphView
        defaultDocument={doc}
        readOnly
        layoutWorker={{ enabled: false }}
        {...props}
      />
    </TooltipProvider>
  );
}
async function graph(props: Record<string, unknown> = {}) {
  const rendered = render(view(props));
  await settle();
  const box = (id: string) =>
    rendered.container.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
  const word = (id: string) => box(id).querySelector<HTMLElement>("[data-status]");
  return { ...rendered, box, word };
}

/** The words drawn on screen, whitespace collapsed, without screen-reader-only text. */
function words(element: Element) {
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (!node.parentElement?.closest(".sr-only")) parts.push(node.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

for (const [chrome, props] of views) {
  test(`graph chrome=${chrome}: the observed state shows the observation's status beside its name`, async () => {
    const { box, word } = await graph({ ...props, inspectionSession: session(frame()) });
    assert.equal(box("draft").firstElementChild!.getAttribute("data-sim"), "active");
    const tag = word("draft");
    assert.ok(tag, "the running state carries a status word");
    assert.equal(tag.dataset.status, "running", "a theme hook with the status itself");
    assert.equal(tag.textContent, "running");
    assert.match(tag.className, /uppercase/, "drawn as RUNNING, like the kind tags");
    assert.equal(words(box("draft")), "Draft running", "beside the name");
    for (const id of ["review", "checks", "approved"])
      assert.equal(word(id), null, `${id} is not running and shows no word`);
  });

  test(`graph chrome=${chrome}: the accessible name says the state is active and its status`, async () => {
    const { box } = await graph({ ...props, inspectionSession: session(frame()) });
    assert.equal(
      box("draft").getAttribute("aria-label"),
      "Draft, state, active, running, 1 outgoing, starts here",
    );
    assert.equal(box("review").getAttribute("aria-label"), "Review, state, 1 outgoing");
  });

  test(`graph chrome=${chrome}: parallel leaves each show the word; their containers do not`, async () => {
    const { box, word } = await graph({
      ...props,
      inspectionSession: session(frame({ status: "waiting", activeIds: ["p-run", "b-run"] })),
    });
    assert.equal(words(box("p-run")), "Reading waiting");
    assert.equal(words(box("b-run")), "Counting waiting");
    for (const id of ["checks", "policy", "budget", "draft"])
      assert.equal(word(id), null, `${id} shows no word`);
    assert.match(box("b-run").getAttribute("aria-label")!, /^Counting, state, active, waiting, /);
    assert.doesNotMatch(box("checks").getAttribute("aria-label")!, /active|waiting/);
  });

  test(`graph chrome=${chrome}: without a status the box draws no word, and the name still says active`, async () => {
    const { box, word } = await graph({
      ...props,
      inspectionSession: session(frame({ status: undefined })),
    });
    assert.equal(word("draft"), null);
    assert.equal(words(box("draft")), "Draft");
    assert.equal(
      box("draft").getAttribute("aria-label"),
      "Draft, state, active, 1 outgoing, starts here",
    );
  });

  test(`graph chrome=${chrome}: the word follows the next observation`, async () => {
    const first = session(frame());
    const { box, word, rerender } = await graph({ ...props, inspectionSession: first });
    assert.ok(word("draft"));
    rerender(
      view({
        ...props,
        inspectionSession: {
          ...first,
          frames: [
            ...first.frames,
            frame({ id: "obs-2", sequence: 2, status: "waiting", activeIds: ["review"] }),
          ],
        },
      }),
    );
    await settle();
    assert.equal(word("draft"), null, "draft is no longer running");
    assert.equal(word("review")?.textContent, "waiting");
    assert.equal(box("draft").getAttribute("aria-label"), "Draft, state, 1 outgoing, starts here");
    assert.equal(
      box("review").getAttribute("aria-label"),
      "Review, state, active, waiting, 1 outgoing",
    );
  });

  test(`graph chrome=${chrome}: an observation that does not match the machine shows no word`, async () => {
    const { box, word } = await graph({
      ...props,
      presentation: { machineVersions: { approval: 2 } },
      inspectionSession: session(frame({ machineVersion: 1 })),
    });
    assert.equal(word("draft"), null);
    assert.doesNotMatch(box("draft").getAttribute("aria-label")!, /active|running/);
  });

  test(`graph chrome=${chrome}: without an inspection session nothing changes`, async () => {
    const { box, word } = await graph(props);
    assert.equal(word("draft"), null);
    assert.equal(box("draft").getAttribute("aria-label"), "Draft, state, 1 outgoing, starts here");
  });
}

/* ─────────────────────── chrome="none": the picture's description ─────────────────────── */

function description(container: Element) {
  const picture = container.querySelector("[data-slot=machine-graph][role=img]")!;
  return container.ownerDocument.getElementById(picture.getAttribute("aria-describedby")!)!
    .textContent!;
}

test('graph chrome="none": the description says which state is running', async () => {
  const { container } = await graph({ chrome: "none", inspectionSession: session(frame()) });
  assert.match(
    description(container),
    /^8 states:.*\. 3 transitions: .*\. Now in Draft: running\.$/,
  );
});

test('graph chrome="none": parallel leaves are listed together, and no status says only where', async () => {
  const { container } = await graph({
    chrome: "none",
    inspectionSession: session(frame({ status: undefined, activeIds: ["p-run", "b-run"] })),
  });
  assert.match(description(container), /\. Now in Reading and Counting\.$/);
});

test('graph chrome="none": no observation, no sentence', async () => {
  const { container } = await graph({ chrome: "none" });
  assert.doesNotMatch(description(container), /Now in/);
});

/* ─────────────── Room for the word: boxes keep their size as the run moves ─────────────── */

test("layout: a state keeps room beside its name for the status word", async () => {
  const { measureNode } = await import("../src/machine-graph/layout.js");
  const node = { id: "w", label: "Awaiting approval", kind: "atomic" } as const;
  const plain = measureNode(node).width;
  const observed = measureNode(node, undefined, 7).width;
  assert.ok(observed - plain >= 7 * 6.4, `${plain} → ${observed}`);
  assert.equal(measureNode(node, undefined, 0).width, plain, "no word, no room");
});

test("graph: while observed, a state is as wide with or without the run in it", async () => {
  const width = (el: HTMLElement) => parseFloat(el.style.width);
  const designed = width((await graph()).box("approved"));
  cleanup();
  const observed = width((await graph({ inspectionSession: session(frame()) })).box("approved"));
  assert.ok(
    observed > designed,
    `room for the word where the run is not: ${designed} → ${observed}`,
  );
  cleanup();
  const { box } = await graph({
    inspectionSession: session(frame({ status: "done", activeIds: ["approved"] })),
  });
  assert.equal(width(box("approved")), observed, "and the same room once it is");
});
