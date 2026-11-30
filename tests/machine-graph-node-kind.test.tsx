import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import "./components-dom.js";
import type { MachineDocument } from "../src/core/index.js";
const { act, cleanup, fireEvent, render } = await import("@testing-library/react");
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
// The graph picks its phone shell from its own width: the desktop canvas unless a test says 375.
let rootWidth = 1280;
const realRect = window.HTMLElement.prototype.getBoundingClientRect;
Object.defineProperty(window.HTMLElement.prototype, "getBoundingClientRect", {
  configurable: true,
  value(this: HTMLElement) {
    if (this.getAttribute("data-slot") !== "machine-graph") return realRect.call(this);
    const width = rootWidth;
    return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: 720, width, height: 720 };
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
afterEach(() => {
  cleanup();
  rootWidth = 1280;
});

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
        { id: "wrap", label: "Wrap-up", kind: "compound", initialId: "filing" },
        { id: "filing", label: "Filing", kind: "atomic", parentId: "wrap" },
        { id: "closed", label: "Closed", kind: "final" },
        { id: "refund", label: "Refund", kind: "submachine", machineId: "refund-flow" },
      ],
      transitions: [
        { id: "t1", sourceId: "draft", targetId: "ask", event: "SUBMIT" },
        { id: "t2", sourceId: "ask", targetId: "agent", event: "ANSWER" },
        { id: "t3", sourceId: "agent", targetId: "checks", event: "SEND" },
        { id: "t4", sourceId: "checks", targetId: "wrap", event: "DONE" },
        { id: "t5", sourceId: "wrap", targetId: "closed", event: "FILED" },
        { id: "t6", sourceId: "refund", targetId: "closed", event: "REFUNDED" },
      ],
    },
    {
      id: "refund-flow",
      label: "Refund flow",
      initialId: "refund-check",
      nodes: [
        { id: "refund-check", label: "Check the order", kind: "atomic" },
        { id: "refund-paid", label: "Paid back", kind: "final" },
      ],
      transitions: [{ id: "r1", sourceId: "refund-check", targetId: "refund-paid", event: "PAY" }],
    },
  ],
};

/** The submachine's icon: the stacked squares its box draws before its name. */
const SUBMACHINE_ICON = "svg.lucide-square-stack";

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

/**
 * The words drawn on screen: each text node a word apart, whitespace collapsed, without text
 * that is only for screen readers (`.sr-only`).
 */
function words(element: Element) {
  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    if (!node.parentElement?.closest(".sr-only")) parts.push(node.textContent ?? "");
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

  test(`graph chrome=${chrome}: a compound box draws no COMPOUND; a region keeps REGION`, async () => {
    const { box } = await graph(props);
    assert.equal(words(box("wrap")), "Wrap-up");
    assert.match(words(box("spam")), /^Spam region$/);
  });

  test(`graph chrome=${chrome}: a host's kindLabel is read in the accessible name`, async () => {
    const { box } = await graph({
      ...props,
      presentation: { nodes: { draft: { kindLabel: "approval" }, wrap: { kindLabel: "batch" } } },
    });
    assert.equal(
      box("draft").getAttribute("aria-label"),
      "Draft, state, approval, 1 outgoing, starts here",
    );
    assert.match(box("wrap").getAttribute("aria-label")!, /^Wrap-up, compound state, batch, /);
    assert.match(words(box("wrap")), /^Wrap-up batch$/, "and drawn on a container too");
  });

  test(`graph chrome=${chrome}: a submachine box shows its icon and Open control, and says "submachine"`, async () => {
    const { box } = await graph(props);
    const refund = box("refund");
    assert.ok(refund.querySelector(SUBMACHINE_ICON), "the submachine icon before its name");
    assert.equal(refund.querySelector(".lucide-circle-dot"), null, "not a final state's ring");
    assert.ok(refund.querySelector("button[aria-label='Open Refund flow']"), "its Open control");
    assert.equal(refund.getAttribute("aria-label"), "Refund, submachine state, 1 outgoing");
  });
}

/* ───────────────────────── The inspector's state list ───────────────────────── */

/** The inspector's state list, by state name: each row's drawn words, and the row itself. */
function stateRows(container: Element) {
  const aside = container.querySelector("aside[aria-label=Inspector]")!;
  return new Map(
    [...aside.querySelectorAll<HTMLElement>("ul > li > button")].map((row) => [
      row.querySelector("span.truncate")!.textContent!,
      row,
    ]),
  );
}

test("inspector list: plain, final and compound states carry no kind word; the final keeps its ring", async () => {
  const { container } = await graph();
  const rows = stateRows(container);
  assert.equal(words(rows.get("Draft")!), "Draft start");
  assert.equal(words(rows.get("Reply drafted")!).includes("state"), false);
  assert.equal(words(rows.get("Wrap-up")!), "Wrap-up");
  assert.equal(words(rows.get("Filing")!), "Filing");
  assert.equal(words(rows.get("Closed")!), "Closed");
  assert.ok(rows.get("Closed")!.querySelector("svg.lucide-circle-dot"), "the ring icon");
  assert.match(rows.get("Closed")!.textContent!, /Closed.*, final state$/, "still heard");
  assert.match(rows.get("Wrap-up")!.textContent!, /, compound state$/, "still heard");
  for (const [name, row] of rows)
    assert.doesNotMatch(words(row), /\b(state|final|compound)\b/i, `${name}: ${words(row)}`);
});

test("inspector list: PARALLEL and REGION stay", async () => {
  const { container } = await graph();
  const rows = stateRows(container);
  assert.equal(words(rows.get("Checks")!), "Checks parallel");
  assert.equal(words(rows.get("Spam")!), "Spam region");
});

test("inspector list: a submachine shows its box's icon, not a dot, and is heard as a submachine", async () => {
  const { container, box } = await graph();
  const row = stateRows(container).get("Refund")!;
  assert.ok(row, "the submachine is listed");
  const icon = row.querySelector(SUBMACHINE_ICON);
  assert.ok(icon, "the submachine icon, as on its box");
  assert.equal(icon.getAttribute("aria-hidden"), "true", "the icon is not read out");
  assert.equal(row.querySelector("span.rounded-full"), null, "no plain state's dot");
  assert.equal(words(row), "Refund", "no kind word drawn: the icon says it");
  assert.match(row.textContent!, /Refund, submachine state$/, "heard as a submachine");
  // The row and the box say the same words.
  assert.match(box("refund").getAttribute("aria-label")!, /^Refund, submachine state, /);
  // Only the submachine takes it.
  for (const [name, other] of stateRows(container))
    if (name !== "Refund") assert.equal(other.querySelector(SUBMACHINE_ICON), null, name);
});

test("inspector list: a state with meta shows its kind's icon and word, compactly", async () => {
  const { container } = await graph();
  const ask = stateRows(container).get("Owner answers")!;
  const tag = ask.querySelector<HTMLElement>("[data-mt-meta]");
  assert.ok(tag, "the meta kind is drawn");
  assert.equal(tag.dataset.mtMeta, "person");
  assert.ok(tag.querySelector("svg.lucide-user"), "the person icon");
  assert.equal(tag.querySelector("b")!.textContent, "Ask");
  assert.match(tag.querySelector("b")!.className, /uppercase/);
  assert.doesNotMatch(words(ask), /Asks role:owner/, "compact: no summary in a list row");
});

test("inspector list: a host's kindLabel wins over the meta kind and the structural word", async () => {
  const { container } = await graph({
    presentation: { nodes: { ask: { kindLabel: "inbox" }, checks: { kindLabel: "fan-out" } } },
  });
  const rows = stateRows(container);
  assert.equal(words(rows.get("Owner answers")!), "Owner answers inbox");
  assert.equal(rows.get("Owner answers")!.querySelector("[data-mt-meta]"), null);
  assert.equal(words(rows.get("Checks")!), "Checks fan-out");
});

/* ───────────────────────────── The phone peek bar ───────────────────────────── */

async function peek(id: string, presentation?: unknown) {
  rootWidth = 375;
  const { container } = await graph({
    readOnly: true,
    selection: { type: "node", id },
    ...(presentation ? { presentation } : {}),
  });
  return container.querySelector<HTMLElement>("[data-slot=machine-peek]")!;
}

test("peek bar: a plain state shows only its name; a final state its ring and name", async () => {
  const draft = await peek("draft");
  assert.ok(draft, "the phone shell's peek bar");
  assert.equal(words(draft), "Draft");
  assert.equal(draft.getAttribute("aria-label"), "Draft, state, open inspector");
  cleanup();
  const closed = await peek("closed");
  assert.equal(words(closed), "Closed");
  assert.ok(closed.querySelector("svg.lucide-circle-dot"), "the ring icon");
  assert.equal(closed.getAttribute("aria-label"), "Closed, final state, open inspector");
});

test("peek bar: a submachine shows its box's icon and is heard as a submachine", async () => {
  const refund = await peek("refund");
  assert.ok(refund.querySelector(SUBMACHINE_ICON), "the submachine icon, as on its box");
  assert.equal(refund.querySelector("span.rounded-full"), null, "no plain state's dot");
  assert.equal(words(refund), "Refund");
  assert.equal(refund.getAttribute("aria-label"), "Refund, submachine state, open inspector");
  cleanup();
  assert.equal((await peek("draft")).querySelector(SUBMACHINE_ICON), null, "only a submachine");
});

test("peek bar: a state with meta shows its kind; PARALLEL stays; a host's kindLabel wins", async () => {
  const ask = await peek("ask");
  const tag = ask.querySelector<HTMLElement>("[data-mt-meta]");
  assert.ok(tag?.querySelector("svg.lucide-user"), "the person icon");
  assert.equal(words(ask), "Owner answers Ask");
  assert.equal(
    ask.getAttribute("aria-label"),
    "Owner answers, state, Ask: Asks role:owner, open inspector",
  );
  cleanup();
  assert.equal(words(await peek("checks")), "Checks parallel");
  cleanup();
  const labelled = await peek("ask", { nodes: { ask: { kindLabel: "inbox" } } });
  assert.equal(words(labelled), "Owner answers inbox");
  assert.equal(
    labelled.getAttribute("aria-label"),
    "Owner answers, state, inbox, Ask: Asks role:owner, open inspector",
  );
});

/* ───────────────────────────── The inspector's pickers ───────────────────────────── */

test("pickers: a state's options carry only PARALLEL or REGION, never STATE, FINAL or COMPOUND", async () => {
  const { container } = await graph();
  const aside = container.querySelector("aside[aria-label=Inspector]")!;
  const label = [...aside.querySelectorAll("label")].find(
    (l) => l.textContent === "Initial state",
  )!;
  const trigger = aside.ownerDocument.getElementById(label.htmlFor)!;
  await act(async () => {
    fireEvent.pointerDown(trigger, { pointerType: "mouse", button: 0 });
    fireEvent.mouseDown(trigger, { button: 0 });
    fireEvent.click(trigger);
  });
  await settle(4);
  const options = [...window.document.querySelectorAll("[role=option]")].map((o) => words(o));
  const shown = JSON.stringify(options);
  assert.ok(options.length >= 5, `the list is open: ${shown}`);
  for (const name of ["Draft", "Closed", "Wrap-up", "Checks parallel"])
    assert.ok(options.includes(name), `${name} in ${shown}`);
  for (const option of options) assert.doesNotMatch(option, /\b(state|final|compound)\b/i, option);
});
