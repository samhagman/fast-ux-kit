import { dom } from "./components-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { RadioCard, RadioGroup } from "../src/components/basic.js";

Object.defineProperty(dom.window, "matchMedia", {
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }),
});

class PointerEventStub extends dom.window.MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? "mouse";
  }
}
Object.defineProperty(dom.window, "PointerEvent", { configurable: true, value: PointerEventStub });
Object.defineProperty(globalThis, "PointerEvent", { configurable: true, value: PointerEventStub });

afterEach(cleanup);

/** Two titled sets of cards in one group: a single choice that spans both. */
function Machines({
  value,
  onValueChange,
}: {
  value?: string;
  onValueChange?: (value: unknown) => void;
}) {
  return (
    <RadioGroup
      label="Machine to open"
      hint="Pick one machine."
      value={value}
      onValueChange={onValueChange}
    >
      <h3>Version 3</h3>
      <div className="cards">
        <RadioCard value="approval@3">
          <svg aria-hidden="true" viewBox="0 0 10 10" />
          <span>approval@3</span>
        </RadioCard>
        <RadioCard value="refund@3">
          <span>refund@3</span>
        </RadioCard>
      </div>
      <h3>Version 2</h3>
      <div className="cards">
        <RadioCard value="approval@2">
          <span>approval@2</span>
        </RadioCard>
        <RadioCard value="refund@2" disabled>
          <span>refund@2</span>
        </RadioCard>
      </div>
    </RadioGroup>
  );
}

const checked = (view: ReturnType<typeof render>) =>
  view
    .getAllByRole("radio")
    .filter((radio) => radio.getAttribute("aria-checked") === "true")
    .map((radio) => radio.textContent);

test("RadioGroup takes RadioCard children: one labelled radio group of named card radios", () => {
  const view = render(<Machines value="refund@3" />);
  const group = view.getByRole("radiogroup");
  assert.ok(view.getByRole("group", { name: "Machine to open" }), "the label names the group");
  assert.equal(view.getAllByRole("radiogroup").length, 1);
  assert.equal(group.querySelectorAll("h3").length, 2, "headings between cards stay in the group");
  const radios = view.getAllByRole("radio");
  assert.deepEqual(
    radios.map((radio) => radio.textContent),
    ["approval@3", "refund@3", "approval@2", "refund@2"],
  );
  for (const radio of radios) {
    assert.equal(radio.tagName, "DIV", "a card holds block content, so it is a div");
    assert.equal(radio.getAttribute("data-slot"), "radio-card");
  }
  assert.ok(view.getByRole("radio", { name: "approval@3" }), "the card's content names it");
  assert.deepEqual(checked(view), ["refund@3"]);
  assert.equal(
    view.getByRole("radio", { name: "refund@3" }).hasAttribute("data-checked"),
    true,
    "the chosen card carries data-checked for its selected look",
  );
  assert.equal(view.getByRole("radio", { name: "refund@2" }).getAttribute("aria-disabled"), "true");
});

test("clicking a card chooses it; a disabled card can't be chosen", () => {
  const seen: unknown[] = [];
  function Controlled() {
    const [value, setValue] = React.useState<string>("approval@3");
    return (
      <Machines
        value={value}
        onValueChange={(next) => {
          seen.push(next);
          setValue(next as string);
        }}
      />
    );
  }
  const view = render(<Controlled />);
  fireEvent.click(view.getByRole("radio", { name: "approval@2" }));
  assert.deepEqual(checked(view), ["approval@2"]);
  fireEvent.click(view.getByRole("radio", { name: "refund@2" }));
  assert.deepEqual(checked(view), ["approval@2"]);
  assert.deepEqual(seen, ["approval@2"]);
});

test("one Tab stop, and the arrow keys move the choice across every card in the group", async () => {
  const seen: unknown[] = [];
  function Controlled() {
    const [value, setValue] = React.useState<string>("refund@3");
    return (
      <Machines
        value={value}
        onValueChange={(next) => {
          seen.push(next);
          setValue(next as string);
        }}
      />
    );
  }
  const view = render(<Controlled />);
  const tabbable = view.getAllByRole("radio").filter((radio) => radio.tabIndex === 0);
  assert.deepEqual(
    tabbable.map((radio) => radio.textContent),
    ["refund@3"],
    "only the chosen card is in the Tab order",
  );
  const from = view.getByRole("radio", { name: "refund@3" });
  await act(async () => from.focus());
  await act(async () => {
    fireEvent.keyDown(from, { key: "ArrowDown" });
  });
  assert.deepEqual(checked(view), ["approval@2"], "the arrow crosses into the next set of cards");
  assert.equal(dom.window.document.activeElement?.textContent, "approval@2");
  const next = view.getByRole("radio", { name: "approval@2" });
  await act(async () => {
    fireEvent.keyDown(next, { key: "ArrowDown" });
  });
  assert.deepEqual(
    checked(view),
    ["approval@3"],
    "the disabled card is skipped and the choice wraps",
  );
  assert.deepEqual(seen, ["approval@2", "approval@3"]);
});

test("RadioCard renders on the server with its state", () => {
  const html = renderToString(<Machines value="approval@3" />);
  assert.match(html, /role="radiogroup"/);
  assert.match(
    html,
    /<div[^>]*role="radio"[^>]*aria-checked="true"[^>]*data-slot="radio-card"|<div[^>]*data-slot="radio-card"[^>]*aria-checked="true"/,
  );
  assert.equal((html.match(/data-slot="radio-card"/g) ?? []).length, 4);
});

test("options and the choice row stay as they were when RadioGroup has no children", () => {
  const view = render(
    <RadioGroup
      label="Stage"
      options={[
        { id: "draft", label: "Draft" },
        { id: "live", label: "Live" },
      ]}
      defaultValue="live"
    />,
  );
  assert.equal(view.getAllByRole("radio").length, 2);
  assert.equal(view.container.querySelector('[data-slot="radio-card"]'), null);
  assert.ok(view.getByRole("radio", { name: "Live" }).hasAttribute("data-checked"));
});
