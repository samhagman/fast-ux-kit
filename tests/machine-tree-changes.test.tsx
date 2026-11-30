import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import { readFileSync } from "node:fs";
import "./components-dom.js";
import { machineTreeRowId, type MachineDocument } from "../src/core/index.js";
const { act, cleanup, render } = await import("@testing-library/react");
const { renderToString } = await import("react-dom/server");
const { MachineTree } = await import("../src/machine-tree/index.js");
const { TooltipProvider } = await import("../src/components/ui/tooltip.js");

/*
 * Comparing versions: the host diffs two versions of a machine and passes the node ids that
 * differ as `changes`. Each listed state's face says so in a word and an attribute, its name
 * says it too, and the details panel lists it. Unknown ids are ignored; no prop changes nothing.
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
const frame = () => new Promise((resolve) => setTimeout(resolve, 20));
afterEach(() => cleanup());

const MACHINE = "vendor-onboarding";
// vendor-onboarding v1: intake, then security and legal review side by side.
const v1: MachineDocument = {
  version: 1,
  rootId: MACHINE,
  machines: [
    {
      id: MACHINE,
      label: "Vendor onboarding",
      initialId: "intake",
      nodes: [
        { id: "intake", label: "Intake", kind: "atomic" },
        { id: "reviews", label: "Reviews", kind: "parallel" },
        { id: "securityReview", label: "Security review", kind: "atomic", parentId: "reviews" },
        { id: "legalReview", label: "Legal review", kind: "atomic", parentId: "reviews" },
        { id: "approved", label: "Approved", kind: "final" },
        { id: "rejected", label: "Rejected", kind: "final" },
      ],
      transitions: [
        { id: "submit", sourceId: "intake", targetId: "reviews", event: "SUBMIT" },
        { id: "approve", sourceId: "reviews", targetId: "approved", event: "APPROVE" },
        { id: "reject", sourceId: "reviews", targetId: "rejected", event: "REJECT" },
      ],
    },
  ],
};
// vendor-onboarding v2: a routing step, and finance review where legal review was.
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
        {
          id: "securityReview",
          label: "Security review",
          kind: "atomic",
          parentId: "reviews",
          description: "Now asks role:security to sign off.",
        },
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

function tree(document: MachineDocument, props: Record<string, unknown> = {}) {
  return (
    <TooltipProvider>
      <MachineTree document={document} {...props} />
    </TooltipProvider>
  );
}
const item = (root: ParentNode, id: string) =>
  root.querySelector<HTMLElement>(`[data-mt-item][data-row-id='${CSS.escape(state(id))}']`)!;
const face = (root: ParentNode, id: string) =>
  item(root, id).querySelector<HTMLElement>(":scope > [data-mt-face]")!;
/** What a face says about the change: its attribute, and its own word (not a child state's). */
function marked(root: ParentNode, id: string) {
  const at = face(root, id);
  const word = [...at.querySelectorAll<HTMLElement>("[data-mt-change]")].find(
    (el) => el.closest("[data-mt-face]") === at,
  );
  return {
    change: at.getAttribute("data-change"),
    word: word?.textContent ?? null,
    wordKind: word?.getAttribute("data-mt-change") ?? null,
  };
}

test("changes: each listed state's face carries the change as an attribute and a word", async () => {
  const view = render(
    tree(v2, {
      changes: {
        added: ["financeReview", "routing", "notInThisVersion"],
        changed: ["securityReview"],
      },
    }),
  );
  await act(frame);
  const root = view.container;
  // A card on the spine, and both lanes of a parallel state.
  assert.deepEqual(marked(root, "routing"), { change: "added", word: "Added", wordKind: "added" });
  assert.deepEqual(marked(root, "financeReview"), {
    change: "added",
    word: "Added",
    wordKind: "added",
  });
  assert.deepEqual(marked(root, "securityReview"), {
    change: "changed",
    word: "Changed",
    wordKind: "changed",
  });
  // Unlisted states, and an id the document does not have, add nothing.
  for (const id of ["intake", "reviews", "approved", "rejected"])
    assert.deepEqual(marked(root, id), { change: null, word: null, wordKind: null }, id);
  assert.equal(root.querySelectorAll("[data-mt-face][data-change]").length, 3);
  assert.equal(root.querySelectorAll("[data-mt-change]").length, 3);

  // The state's accessible name says it in words, not only colour.
  assert.match(item(root, "financeReview").getAttribute("aria-label")!, /^Finance review, .*added/);
  assert.match(item(root, "routing").getAttribute("aria-label")!, /^Routing, .*added/);
  assert.match(
    item(root, "securityReview").getAttribute("aria-label")!,
    /^Security review, .*changed/,
  );
  assert.doesNotMatch(item(root, "intake").getAttribute("aria-label")!, /added|changed|removed/);
});

test("changes: chrome=none marks the faces too, and its description lists the changes", async () => {
  const view = render(
    tree(v1, {
      chrome: "none",
      changes: { changed: ["reviews", "securityReview"], removed: ["legalReview", "nope"] },
    }),
  );
  await act(frame);
  const root = view.container;
  // A container (the parallel state) and both of its lanes.
  assert.deepEqual(marked(root, "reviews"), {
    change: "changed",
    word: "Changed",
    wordKind: "changed",
  });
  assert.deepEqual(marked(root, "securityReview"), {
    change: "changed",
    word: "Changed",
    wordKind: "changed",
  });
  assert.deepEqual(marked(root, "legalReview"), {
    change: "removed",
    word: "Removed",
    wordKind: "removed",
  });
  assert.equal(root.querySelectorAll("[data-mt-face][data-change]").length, 3);
  const picture = root.querySelector<HTMLElement>("[data-slot=machine-tree]")!;
  const description = document.getElementById(picture.getAttribute("aria-describedby")!)!;
  assert.match(description.textContent!, /Changed: Reviews and Security review\./);
  assert.match(description.textContent!, /Removed: Legal review\./);
  assert.doesNotMatch(description.textContent!, /nope|Added/);
});

test("changes: the details panel lists the change of the selected state", async () => {
  const view = render(
    tree(v2, {
      changes: { added: ["financeReview"], changed: ["securityReview"] },
      defaultSelectedId: state("financeReview"),
      defaultPanelOpen: true,
      defaultPanelTab: "details",
    }),
  );
  await act(frame);
  const panel = view.getByRole("complementary", { name: "Inspector" });
  const fact = (term: string) => {
    const dt = [...panel.querySelectorAll("dt")].find((el) => el.textContent === term);
    return dt?.nextElementSibling?.textContent;
  };
  assert.equal(fact("change"), "added");
  view.rerender(
    tree(v2, {
      changes: { added: ["financeReview"], changed: ["securityReview"] },
      selectedId: state("intake"),
      defaultPanelOpen: true,
      defaultPanelTab: "details",
    }),
  );
  await act(frame);
  assert.equal(fact("change"), undefined, "an unchanged state has no change fact");
});

test("changes: no prop, an empty one, or only unknown ids leave the markup as it was", () => {
  for (const doc of [v1, v2]) {
    for (const chrome of ["full", "none"] as const) {
      const before = renderToString(tree(doc, { chrome }));
      assert.doesNotMatch(before, /data-change|data-mt-change/);
      for (const changes of [{}, { added: [] }, { added: ["ghost"], removed: ["alsoGhost"] }])
        assert.equal(renderToString(tree(doc, { chrome, changes })), before);
    }
  }
});

test("changes: the default treatment uses kit tokens and logical properties only", () => {
  const css = readFileSync(
    new URL("../src/machine-tree/machine-tree.css", import.meta.url),
    "utf8",
  );
  for (const [kind, token] of [
    ["added", "--success"],
    ["changed", "--warning"],
    ["removed", "--destructive"],
  ] as const)
    assert.match(
      css,
      new RegExp(`\\[data-change="${kind}"\\][^{]*\\{[^}]*var\\(${token}\\)`),
      `${kind} uses ${token}`,
    );
  const rules = [...css.matchAll(/([^{}]*\[data-(?:mt-)?change[^{}]*)\{([^}]*)\}/g)];
  assert.ok(rules.length > 0);
  for (const [, selector, body] of rules)
    assert.doesNotMatch(body!, /(^|[\s;-])(left|right)\s*:|-(left|right)\b/, selector);
});
