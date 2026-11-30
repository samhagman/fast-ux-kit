import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import "./components-dom.js";
import * as core from "../src/core/index.js";
import type { MachineDocument, MachineTransition } from "../src/core/index.js";
const { act, cleanup, render } = await import("@testing-library/react");
const { MachineGraphView } = await import("../src/machine-graph/index.js");
const { machineTreeRowId } = core;
const { MachineTree } = await import("../src/machine-tree/index.js");
const { TooltipProvider } = await import("../src/components/ui/tooltip.js");
const { describeMachine } = await import("../src/machine-shared/machine-copy.js");
const { chipWidth, transitionLabel } = await import("../src/machine-graph/layout.js");

/*
 * A transition that fires after a delay: `after: "24h"`. It is never automatic. The event that
 * fires it is its `event`, or "after 24h" when it has none, so a host (or the simulator) sends the
 * same event a document that wrote `event: "after 24h"` always used. Machine Graph and Machine Tree
 * both show the timer icon and the delay, and both say "after 24 hours" to a screen reader.
 */
Object.defineProperty(window.Element.prototype, "getAnimations", {
  configurable: true,
  value: () => [],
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

// An invented approval: an owner answers, or it expires after a day; a draft is reminded hourly.
const doc: MachineDocument = {
  version: 1,
  rootId: "approval",
  machines: [
    {
      id: "approval",
      label: "Approval",
      initialId: "draft",
      nodes: [
        { id: "draft", label: "Draft", kind: "atomic" },
        { id: "ask", label: "Owner answers", kind: "atomic" },
        { id: "approved", label: "Approved", kind: "final" },
        { id: "expired", label: "Expired", kind: "final" },
      ],
      transitions: [
        { id: "submit", sourceId: "draft", targetId: "ask", event: "SUBMIT" },
        { id: "approve", sourceId: "ask", targetId: "approved", event: "APPROVE" },
        { id: "expire", sourceId: "ask", targetId: "expired", after: "24h" },
      ],
    },
  ],
};
const t = (patch: Partial<MachineTransition>): MachineTransition => ({
  id: "t",
  sourceId: "a",
  targetId: "b",
  ...patch,
});

test("core: the event that fires a transition, and what it says", () => {
  assert.equal(core.machineTransitionEvent(t({ event: "SUBMIT" })), "SUBMIT");
  assert.equal(core.machineTransitionEvent(t({})), "", "no event, no delay: automatic");
  assert.equal(core.machineTransitionEvent(t({ after: "24h" })), "after 24h");
  assert.equal(core.machineTransitionEvent(t({ event: "EXPIRED", after: "24h" })), "EXPIRED");
  assert.equal(core.machineTransitionTrigger(t({ after: "24h" })), "after 24h");
  assert.equal(
    core.machineTransitionTrigger(t({ event: "EXPIRED", after: "24h" })),
    "EXPIRED after 24h",
  );
  assert.equal(core.machineTransitionTrigger(t({ event: "after 24h", after: "24h" })), "after 24h");
  assert.equal(core.machineTransitionTrigger(t({})), "");
  assert.equal(core.spokenMachineTransitionTrigger(t({ after: "24h" })), "after 24 hours");
  assert.equal(
    core.spokenMachineTransitionTrigger(t({ event: "EXPIRED", after: "24h" })),
    "EXPIRED after 24 hours",
  );
  assert.equal(core.spokenMachineTransitionTrigger(t({ event: "SUBMIT" })), "SUBMIT");
});

test("core: delays in words, singular and plural, and anything else as written", () => {
  const said = {
    "1h": "1 hour",
    "24h": "24 hours",
    "30s": "30 seconds",
    "1s": "1 second",
    "15m": "15 minutes",
    "1m": "1 minute",
    "14d": "14 days",
    "1d": "1 day",
    "2w": "2 weeks",
    "500ms": "500 milliseconds",
    "1.5h": "1.5 hours",
    " 7d ": "7 days",
    "2 business days": "2 business days",
  };
  for (const [delay, words] of Object.entries(said))
    assert.equal(core.spokenMachineDelay(delay), words, delay);
  assert.equal(core.machineDelayMs("24h"), 86_400_000);
  assert.equal(core.machineDelayMs("30s"), 30_000);
  assert.equal(core.machineDelayMs("2w"), 1_209_600_000);
  assert.equal(core.machineDelayMs("soon"), undefined);
});

test("core runtime: a timed transition is never automatic, and fires on its event", () => {
  const start = core.createMachineSnapshot(doc);
  const asked = core.sendMachineEvent(doc, start, { type: "SUBMIT" });
  assert.deepEqual(asked.activeIds, ["ask"], "the delay does not fire on its own");
  const enabled = core.getEnabledMachineTransitions(doc, asked);
  assert.deepEqual(enabled.map((x) => x.id).sort(), ["approve", "expire"]);
  assert.deepEqual(
    core.getEnabledMachineTransitions(doc, asked, { type: "after 24h" }).map((x) => x.id),
    ["expire"],
  );
  assert.deepEqual(core.sendMachineEvent(doc, asked, { type: "after 24h" }).activeIds, ["expired"]);
  assert.equal(
    core.explainMachineEvent(doc.machines[0]!, asked, { type: "after 24h" }),
    "another transition takes priority",
    "the event has a handler here",
  );
  // With an event of its own, that event fires it.
  const named: MachineDocument = {
    ...doc,
    machines: [
      {
        ...doc.machines[0]!,
        transitions: doc.machines[0]!.transitions.map((x) =>
          x.id === "expire" ? { ...x, event: "EXPIRED" } : x,
        ),
      },
    ],
  };
  const waiting = core.sendMachineEvent(named, core.createMachineSnapshot(named), {
    type: "SUBMIT",
  });
  assert.deepEqual(core.sendMachineEvent(named, waiting, { type: "EXPIRED" }).activeIds, [
    "expired",
  ]);
  // A document that wrote the delay as its event name works as it always did.
  const literal: MachineDocument = {
    ...doc,
    machines: [
      {
        ...doc.machines[0]!,
        transitions: doc.machines[0]!.transitions.map((x) =>
          x.id === "expire"
            ? { id: x.id, sourceId: x.sourceId, targetId: x.targetId, event: "after 24h" }
            : x,
        ),
      },
    ],
  };
  const old = core.sendMachineEvent(literal, core.createMachineSnapshot(literal), {
    type: "SUBMIT",
  });
  assert.deepEqual(core.sendMachineEvent(literal, old, { type: "after 24h" }).activeIds, [
    "expired",
  ]);
});

test("core validation: after must be text, and a delay it cannot read is a warning", () => {
  const withAfter = (after: unknown) =>
    core.validateMachineDocument({
      ...doc,
      machines: [
        {
          ...doc.machines[0]!,
          transitions: [
            ...doc.machines[0]!.transitions.filter((x) => x.id !== "expire"),
            { id: "expire", sourceId: "ask", targetId: "expired", after } as MachineTransition,
          ],
        },
      ],
    });
  assert.deepEqual(withAfter("24h"), []);
  const bad = withAfter(24);
  assert.ok(
    bad.some((i) => i.code === "invalid-transition-field" && i.severity === "error"),
    JSON.stringify(bad),
  );
  const unread = withAfter("soon");
  assert.deepEqual(
    unread.map((i) => [i.code, i.severity, i.transitionId]),
    [["unknown-delay", "warning", "expire"]],
  );
});

test("describeMachine and the chip: the delay is shown as written and said in words", () => {
  const graph = doc.machines[0]!;
  assert.match(describeMachine(graph), /after 24 hours from Owner answers to Expired/);
  assert.doesNotMatch(describeMachine(graph), /always/);
  const expire = graph.transitions.find((x) => x.id === "expire")!;
  assert.equal(transitionLabel(expire), "after 24h");
  // The chip draws the timer icon before the delay: its width counts the icon.
  assert.ok(chipWidth("after 24h", true) > chipWidth("after 24h"));
});

test("graph chrome=none: the canvas description says after 24 hours", async () => {
  const view = render(
    <TooltipProvider>
      <MachineGraphView defaultDocument={doc} layoutWorker={{ enabled: false }} chrome="none" />
    </TooltipProvider>,
  );
  await settle();
  const root = view.container.querySelector<HTMLElement>("[data-slot=machine-graph]")!;
  const description = root.ownerDocument.getElementById(
    root.getAttribute("aria-describedby") ?? "",
  )?.textContent;
  assert.match(description ?? "", /after 24 hours from Owner answers to Expired/);
});

test("tree: a timed route shows the timer icon and the delay, says it in words, and is marked data-timed", async () => {
  const view = render(
    <TooltipProvider>
      <MachineTree document={doc} />
    </TooltipProvider>,
  );
  await settle(4);
  const route = view.container.querySelector<HTMLElement>(
    `[data-mt-item][data-row-id='${CSS.escape(machineTreeRowId("transition", "approval", "expire"))}']`,
  )!;
  assert.ok(route, "the route is drawn");
  const pill = route.querySelector<HTMLElement>("[data-timed]");
  assert.ok(pill, "the route's event pill carries data-timed");
  assert.equal(pill.getAttribute("data-timed"), "24h");
  assert.ok(pill.querySelector("svg.lucide-clock"), "the timer icon");
  assert.match(pill.textContent ?? "", /^after 24h$/);
  assert.doesNotMatch(route.textContent ?? "", /automatic/);
  assert.match(route.getAttribute("aria-label") ?? "", /^after 24 hours, to Expired/);
  // An event route has neither.
  const submit = view.container.querySelector<HTMLElement>(
    `[data-mt-item][data-row-id='${CSS.escape(machineTreeRowId("transition", "approval", "submit"))}']`,
  )!;
  assert.equal(submit.querySelector("[data-timed]"), null);
  assert.equal(submit.querySelector("svg.lucide-clock"), null);
});
