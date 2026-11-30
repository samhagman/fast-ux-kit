import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import "./components-dom.js";
import type { MachineDocument } from "../src/core/index.js";
const { act, cleanup, render } = await import("@testing-library/react");
const { MachineGraphView } = await import("../src/machine-graph/index.js");
const { TooltipProvider } = await import("../src/components/ui/tooltip.js");

/*
 * What a Machine Graph box says about its kind. A plain state and a final state carry no kind word:
 * the box is obviously a state, and a final state already has its double frame and ring icon. A
 * state the host describes with `meta` shows that kind (icon, word, summary) the way Machine Tree
 * does. Screen readers still hear what each node is.
 */
Object.defineProperty(window.Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
});
// The graph picks its phone shell from its own width: keep it on the desktop canvas.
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

// An invented support case: a person is asked, an agent drafts, then it closes; checks run in parallel.
const doc: MachineDocument = {
  version: 1,
  rootId: "case",
  machines: [
    {
      id: "case",
      label: "Support case",
      initialId: "draft",
      nodes: [
        { id: "draft", label: "Draft", kind: "atomic" },
        {
          id: "ask",
          label: "Owner answers",
          kind: "atomic",
          meta: { kind: "Ask", icon: "person", summary: "Asks role:owner" },
        },
        {
          id: "agent",
          label: "Reply drafted",
          kind: "atomic",
          meta: {
            kind: "Agent",
            icon: "agent",
            summary: "Writes the reply",
            details: [{ label: "model", value: "house model" }],
          },
        },
        { id: "checks", label: "Checks", kind: "parallel" },
        { id: "spam", label: "Spam", kind: "compound", parentId: "checks", initialId: "spam-run" },
        { id: "spam-run", label: "Scanning", kind: "atomic", parentId: "spam" },
        { id: "closed", label: "Closed", kind: "final" },
      ],
      transitions: [
        { id: "t1", sourceId: "draft", targetId: "ask", event: "SUBMIT" },
        { id: "t2", sourceId: "ask", targetId: "agent", event: "ANSWER" },
        { id: "t3", sourceId: "agent", targetId: "checks", event: "SEND" },
        { id: "t4", sourceId: "checks", targetId: "closed", event: "DONE" },
      ],
    },
  ],
};

const views = [
  ["full", {}],
  ["none", { chrome: "none" }],
] as const;

async function graph(props: Record<string, unknown> = {}) {
  const view = render(
    <TooltipProvider>
      <MachineGraphView defaultDocument={doc} layoutWorker={{ enabled: false }} {...props} />
    </TooltipProvider>,
  );
  await settle();
  const box = (id: string) =>
    view.container.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)!;
  return { ...view, box };
}

/** The words a box draws on screen: each text node a word apart, whitespace collapsed. */
function words(element: Element) {
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    parts.push(node.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

for (const [chrome, props] of views) {
  test(`graph chrome=${chrome}: a plain state and a final state carry no kind word`, async () => {
    const { box } = await graph(props);
    for (const id of ["draft", "closed", "spam-run"]) {
      assert.ok(box(id), `${id} is drawn`);
      assert.doesNotMatch(words(box(id)), /\b(state|final)\b/i, `${id}: ${words(box(id))}`);
    }
    assert.equal(words(box("draft")), "Draft");
    assert.equal(words(box("closed")), "Closed");
    // The final state is still told apart: the ring icon and the double frame.
    assert.ok(box("closed").querySelector("svg.lucide-circle-dot"), "the ring icon");
    assert.match(box("closed").firstElementChild!.className, /outline-1/, "the double frame");
  });

  test(`graph chrome=${chrome}: a state with meta shows its kind's icon, word and summary`, async () => {
    const { box } = await graph(props);
    const ask = box("ask").querySelector<HTMLElement>("[data-mt-meta]");
    assert.ok(ask, "the ask box shows its meta");
    assert.equal(ask.dataset.mtMeta, "person");
    assert.ok(ask.querySelector("svg.lucide-user"), "the person icon");
    const kind = ask.querySelector("b")!;
    assert.equal(kind.textContent, "Ask");
    assert.match(kind.className, /uppercase/, "drawn as ASK, in the tree's style");
    assert.match(kind.className, /--mt-meta/, "in the kind's colour");
    assert.match(words(ask), /Ask Asks role:owner/);
    assert.doesNotMatch(words(box("ask")), /\bstate\b/i, "no structural word beside it");
    const agent = box("agent").querySelector<HTMLElement>("[data-mt-meta]")!;
    assert.equal(agent.dataset.mtMeta, "agent");
    assert.ok(agent.querySelector("svg.lucide-bot"), "the agent icon");
    assert.match(words(agent), /Agent Writes the reply/);
    assert.equal(box("draft").querySelector("[data-mt-meta]"), null, "only where declared");
  });

  test(`graph chrome=${chrome}: a parallel container keeps its PARALLEL tag`, async () => {
    const { box } = await graph(props);
    assert.match(words(box("checks")), /Checks\s*parallel/);
  });

  test(`graph chrome=${chrome}: accessible names still say what each node is`, async () => {
    const { box } = await graph(props);
    assert.equal(box("draft").getAttribute("aria-label"), "Draft, state, 1 outgoing, starts here");
    assert.equal(box("closed").getAttribute("aria-label"), "Closed, final state, 0 outgoing");
    assert.match(box("checks").getAttribute("aria-label")!, /^Checks, parallel state, /);
    assert.equal(
      box("ask").getAttribute("aria-label"),
      "Owner answers, state, Ask: Asks role:owner, 1 outgoing",
    );
    assert.match(box("agent").getAttribute("aria-label")!, /^Reply drafted, state, Agent: /);
  });

  test(`graph chrome=${chrome}: a host's presentation kindLabel still shows, and wins`, async () => {
    const { box } = await graph({
      ...props,
      presentation: { nodes: { draft: { kindLabel: "approval" }, ask: { kindLabel: "inbox" } } },
    });
    assert.match(words(box("draft")), /^Draft\s*approval$/);
    const tag = [...box("ask").querySelectorAll("span")].find((s) => s.textContent === "inbox");
    assert.ok(tag, "the host's label is drawn on the ask box");
    assert.match(tag.className, /uppercase/);
  });
}
