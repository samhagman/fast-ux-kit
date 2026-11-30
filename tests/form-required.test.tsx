import { dom } from "./components-dom.js";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import * as React from "react";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Field, Form, NumberField, PasswordInput, TextArea } from "../src/components/basic.js";

Object.defineProperty(globalThis, "FormData", { value: dom.window.FormData, configurable: true });
afterEach(async () => {
  await act(async () => {
    cleanup();
  });
});

/** The text the control is described by, one entry per element, in order. */
function describedErrors(control: HTMLElement) {
  return (control.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id))
    .filter((element): element is HTMLElement => Boolean(element))
    .map((element) => element.textContent);
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    fireEvent.submit(form);
    await Promise.resolve();
  });
}

test("an empty required Field stops the submit with a visible, named error and takes focus", async () => {
  let submitted = 0;
  const view = render(
    <Form onFormSubmit={() => submitted++}>
      <Field label="Machine name" name="machine" required />
      <button type="submit">Start</button>
    </Form>,
  );
  const control = view.getByRole("textbox", { name: /Machine name/ });
  assert.equal(view.queryByText("Enter a machine name."), null, "no error before a submit");
  await submit(view.container.querySelector("form")!);
  assert.equal(submitted, 0, "the submit is blocked");
  const message = await waitFor(() => view.getByText("Enter a machine name."));
  assert.ok(!message.closest("[hidden]"), "the message shows");
  assert.equal(document.activeElement, control, "focus goes to the empty field");
  assert.equal(control.getAttribute("aria-invalid"), "true");
  assert.deepEqual(describedErrors(control), ["Enter a machine name."], "the control reads it");
});

test("typing a value clears the error, and the next submit goes through", async () => {
  const submitted: Record<string, unknown>[] = [];
  const view = render(
    <Form onFormSubmit={(values) => submitted.push(values)}>
      <Field label="Machine name" name="machine" required />
    </Form>,
  );
  const form = view.container.querySelector("form")!;
  await submit(form);
  await waitFor(() => view.getByText("Enter a machine name."));
  const control = view.getByRole("textbox", { name: /Machine name/ });
  await act(async () => {
    fireEvent.change(control, { target: { value: "approval@3" } });
  });
  await waitFor(() => assert.equal(view.queryByText("Enter a machine name."), null));
  await submit(form);
  await waitFor(() => assert.deepEqual(submitted, [{ machine: "approval@3" }]));
});

test("a field's own requiredMessage replaces the default", async () => {
  const view = render(
    <Form>
      <Field
        label="Key"
        name="key"
        required
        requiredMessage="Enter the instance key, like APPROVAL-1."
      />
    </Form>,
  );
  await submit(view.container.querySelector("form")!);
  await waitFor(() => view.getByText("Enter the instance key, like APPROVAL-1."));
  assert.equal(view.queryByText("Enter a key."), null);
});

test("the default reads 'an' before a vowel and keeps an acronym's capitals", async () => {
  const view = render(
    <Form>
      <Field label="Email address" name="email" required />
      <Field label="URL" name="url" required />
      <TextArea label="Reason" name="reason" required />
    </Form>,
  );
  await submit(view.container.querySelector("form")!);
  await waitFor(() => view.getByText("Enter an email address."));
  view.getByText("Enter a URL.");
  view.getByText("Enter a reason.");
  assert.equal(
    document.activeElement,
    view.getByRole("textbox", { name: /Email address/ }),
    "focus goes to the first empty field",
  );
});

test("an optional field never shows the message, and the form submits", async () => {
  let submitted = 0;
  const view = render(
    <Form onFormSubmit={() => submitted++}>
      <Field label="Note" name="note" />
    </Form>,
  );
  await submit(view.container.querySelector("form")!);
  assert.equal(submitted, 1);
  assert.equal(view.queryByText(/^Enter a/), null);
});

test("an error passed in shows alone, in place of the required message", async () => {
  const view = render(
    <Form>
      <Field label="Owner" name="owner" required error="Pick someone with role:owner." />
    </Form>,
  );
  await submit(view.container.querySelector("form")!);
  await waitFor(() => view.getByText("Pick someone with role:owner."));
  assert.equal(view.queryByText("Enter an owner."), null);
});

test("a required TextArea, NumberField and PasswordInput say so too, and are read with it", async () => {
  const view = render(
    <Form>
      <TextArea label="Reason" name="reason" required />
      <NumberField label="Retry count" name="retries" required />
      <PasswordInput label="Password" name="password" required />
    </Form>,
  );
  await submit(view.container.querySelector("form")!);
  await waitFor(() => view.getByText("Enter a reason."));
  view.getByText("Enter a retry count.");
  view.getByText("Enter a password.");
  const reason = view.getByRole("textbox", { name: /Reason/ });
  assert.equal(document.activeElement, reason);
  assert.equal(reason.getAttribute("aria-invalid"), "true");
  assert.deepEqual(describedErrors(reason), ["Enter a reason."]);
});
