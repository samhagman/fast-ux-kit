import { browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, render } from "@testing-library/react";
import { CheckIcon, ClockIcon } from "lucide-react";
import { Badge, type BadgeTone } from "../src/components/ui/badge.js";

const { hydrateRoot } = await import("react-dom/client");

afterEach(async () => {
  await act(async () => {
    cleanup();
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

const tones: readonly BadgeTone[] = ["neutral", "info", "success", "warning", "error"];
/** The theme token each tone reads, the same tokens Alert and Text use for their tones. */
const toneTokens: Record<BadgeTone, string> = {
  neutral: "--muted-foreground",
  info: "--signal",
  success: "--success",
  warning: "--warning",
  error: "--destructive",
};

function classTokens(root: Element) {
  return [root, ...root.querySelectorAll("*")]
    .flatMap((element) => (element.getAttribute("class") ?? "").split(/\s+/))
    .filter(Boolean);
}

function badges(container: Element) {
  return [...container.querySelectorAll('[data-slot="badge"]')];
}

test("without tone or icon a badge renders as before: no data-tone, no icon slot", () => {
  const view = render(
    <>
      <Badge>Published</Badge>
      <Badge variant="outline">3 comments</Badge>
    </>,
  );
  for (const badge of badges(view.container)) {
    assert.equal(badge.hasAttribute("data-tone"), false);
    assert.equal(badge.querySelector('[data-slot="badge-icon"]'), null);
    assert.equal(badge.children.length, 0, "only the text");
  }
  assert.deepEqual(
    badges(view.container).map((badge) => badge.getAttribute("data-variant")),
    ["default", "outline"],
  );
});

test("tone sets data-tone, whatever the variant, and leaves data-variant alone", () => {
  const view = render(
    <>
      {tones.map((tone) => (
        <Badge key={tone} variant="outline" tone={tone}>
          {tone}
        </Badge>
      ))}
      <Badge variant="secondary" tone="success">
        Passing
      </Badge>
    </>,
  );
  assert.deepEqual(
    badges(view.container).map((badge) => [
      badge.getAttribute("data-variant"),
      badge.getAttribute("data-tone"),
    ]),
    [
      ["outline", "neutral"],
      ["outline", "info"],
      ["outline", "success"],
      ["outline", "warning"],
      ["outline", "error"],
      ["secondary", "success"],
    ],
  );
});

test("a data-tone the consumer passes wins over the tone prop, so a theme's own tones keep working", () => {
  const view = render(
    <>
      <Badge variant="outline" data-tone="wait">
        Waiting
      </Badge>
      <Badge variant="outline" tone="success" data-tone="wait">
        Waiting
      </Badge>
    </>,
  );
  assert.deepEqual(
    badges(view.container).map((badge) => badge.getAttribute("data-tone")),
    ["wait", "wait"],
  );
});

test("each tone colours the border and the icon from one theme token, keyed on data-tone", () => {
  const view = render(
    <Badge variant="outline" tone="success" icon={<CheckIcon />}>
      Passing
    </Badge>,
  );
  const tokens = classTokens(view.container.querySelector('[data-slot="badge"]')!);
  for (const tone of tones) {
    assert.ok(
      tokens.includes(`data-[tone=${tone}]:[--fux-badge-tone:var(${toneTokens[tone]})]`),
      `${tone} reads ${toneTokens[tone]}`,
    );
    assert.ok(
      tokens.includes(`data-[tone=${tone}]:border-[color:var(--fux-badge-accent)]`),
      `${tone} colours the border`,
    );
  }
  const icon = view.container.querySelector('[data-slot="badge-icon"]')!;
  assert.ok(
    classTokens(icon).includes("text-[color:var(--fux-badge-accent,currentColor)]"),
    "the icon takes the tone, or the badge's text colour without one",
  );
  // Whatever reads the tone is keyed on a tone the kit knows, so an untoned badge (or one with
  // a theme's own data-tone) computes exactly as before. Only the accent's definition is not.
  const known = new RegExp(`^data-\\[tone=(${tones.join("|")})\\]:`);
  const badgeTokens = classTokens(view.container.querySelector('[data-slot="badge"]')!).filter(
    (token) => token.includes("fux-badge") && !icon.classList.contains(token),
  );
  assert.deepEqual(
    badgeTokens.filter((token) => !known.test(token)),
    ["[--fux-badge-accent:color-mix(in_oklab,var(--fux-badge-tone)_65%,var(--foreground))]"],
  );
});

test("every tone color is a theme token and every side is logical", () => {
  const view = render(
    <>
      {tones.map((tone) => (
        <Badge key={tone} variant="outline" tone={tone} icon={<ClockIcon />}>
          {tone}
        </Badge>
      ))}
    </>,
  );
  const tokens = badges(view.container).flatMap(classTokens);
  const literal =
    /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(white|black)\b|-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/i;
  assert.deepEqual(
    tokens.filter((token) => literal.test(token)),
    [],
    "no literal colors",
  );
  for (const token of tokens.filter((token) => /\[[^\]]*\(/.test(token)))
    for (const value of token.matchAll(/var\(([^),]+)/g))
      assert.match(value[1]!, /^--[a-z0-9-]+$/, `${token} reads a token`);
  const physical =
    /(^|:)-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)(-|$)/;
  assert.deepEqual(
    tokens.filter((token) => physical.test(token)),
    [],
  );
});

test("icon renders first, in an aria-hidden slot sized like the badge's svg", () => {
  const view = render(
    <Badge variant="outline" tone="warning" icon={<ClockIcon data-testid="glyph" />}>
      Queued
    </Badge>,
  );
  const badge = view.container.querySelector('[data-slot="badge"]')!;
  const icon = badge.firstElementChild!;
  assert.equal(icon.getAttribute("data-slot"), "badge-icon");
  assert.equal(icon.tagName.toLowerCase(), "span");
  assert.equal(icon.getAttribute("aria-hidden"), "true", "the word says the status");
  assert.ok(icon.querySelector('[data-testid="glyph"]'));
  assert.ok(classTokens(icon).includes("[&>svg]:size-3!"), "the same 12px as a bare svg");
  assert.equal(badge.textContent, "Queued");
  assert.equal(view.getByText("Queued"), badge, "the text is the badge's own");
});

test("no icon, null or false leaves no icon slot", () => {
  const view = render(
    <>
      <Badge tone="info">Running</Badge>
      <Badge tone="info" icon={null}>
        Running
      </Badge>
      <Badge tone="info" icon={false}>
        Running
      </Badge>
    </>,
  );
  assert.equal(view.container.querySelector('[data-slot="badge-icon"]'), null);
});

test("with asChild the icon goes inside the child element, before its own children", () => {
  const view = render(
    <Badge asChild variant="outline" tone="error" icon={<CheckIcon />}>
      <a href="#build-12">
        Failing <b>3</b>
      </a>
    </Badge>,
  );
  const link = view.getByRole("link");
  assert.equal(link.getAttribute("data-slot"), "badge");
  assert.equal(link.getAttribute("data-tone"), "error");
  assert.deepEqual(
    [...link.children].map((child) => child.getAttribute("data-slot") ?? child.tagName),
    ["badge-icon", "B"],
  );
  assert.equal(link.textContent, "Failing 3");
  view.unmount();
  const plain = render(
    <Badge asChild>
      <a href="#build-12">Passing</a>
    </Badge>,
  );
  const plainLink = plain.getByRole("link");
  assert.equal(plainLink.innerHTML, "Passing", "asChild without an icon is unchanged");
  assert.equal(plainLink.hasAttribute("data-tone"), false);
});

test("server markup equals the hydrated markup", async () => {
  const tree = (
    <>
      <Badge variant="outline" tone="success" icon={<CheckIcon />}>
        Passing
      </Badge>
      <Badge asChild tone="neutral" icon={<ClockIcon />}>
        <a href="#skipped">Skipped</a>
      </Badge>
    </>
  );
  const html = renderToString(tree);
  assert.equal(renderToString(tree), html, "server rendering is stable");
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
    assert.equal(host.innerHTML, server, "hydration changes nothing");
  } finally {
    await act(async () => root?.unmount());
    host.remove();
  }
});
