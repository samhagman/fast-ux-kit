import { dom, browserErrors } from "./components-dom.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test, { afterEach } from "node:test";
import * as React from "react";
import { renderToString } from "react-dom/server";
import { act, cleanup, render } from "@testing-library/react";
import { CircleAlertIcon } from "lucide-react";
import {
  Alert,
  AlertActions,
  AlertDescription,
  AlertTitle,
  CommandLine,
  Field,
} from "../src/components/index.js";

const { hydrateRoot } = await import("react-dom/client");

afterEach(async () => {
  await act(async () => {
    cleanup();
  });
  assert.deepEqual(browserErrors.splice(0), []);
});

/** An alert as an application would write one: what happened, then the next step. */
function SyncAlert(props: React.ComponentProps<typeof Alert>) {
  return (
    <Alert icon={<CircleAlertIcon />} {...props}>
      <AlertTitle>Sync stopped</AlertTitle>
      <AlertDescription>3 notes on this device have not reached the server.</AlertDescription>
      <AlertActions>
        <button type="button">Try again</button>
        <a href="#waiting">See what is waiting</a>
      </AlertActions>
    </Alert>
  );
}

/** Every class name on the alert and its parts. */
function classTokens(root: Element) {
  return [root, ...root.querySelectorAll("*")]
    .flatMap((element) => (element.getAttribute("class") ?? "").split(/\s+/))
    .filter(Boolean);
}

test("errors interrupt (role alert); info, success and warning wait their turn (role status)", () => {
  const cases = [
    [undefined, "info", "status"],
    ["info", "info", "status"],
    ["success", "success", "status"],
    ["warning", "warning", "status"],
    ["error", "error", "alert"],
    // shadcn's names keep working as aliases.
    ["default", "info", "status"],
    ["destructive", "error", "alert"],
  ] as const;
  for (const [variant, tone, role] of cases) {
    const view = render(<SyncAlert variant={variant} />);
    const alert = view.getByRole(role);
    assert.equal(alert.getAttribute("data-slot"), "alert");
    assert.equal(alert.getAttribute("data-variant"), tone, `${variant} renders as ${tone}`);
    assert.match(alert.textContent ?? "", /Sync stopped/);
    view.unmount();
  }
});

test("a consumer's role wins over the variant's", () => {
  const view = render(
    <>
      <SyncAlert variant="error" role="status" />
      <SyncAlert variant="info" role="alert" />
      <SyncAlert variant="warning" role="note" />
    </>,
  );
  const roots = [...view.container.querySelectorAll('[data-slot="alert"]')];
  assert.deepEqual(
    roots.map((root) => [root.getAttribute("data-variant"), root.getAttribute("role")]),
    [
      ["error", "status"],
      ["info", "alert"],
      ["warning", "note"],
    ],
  );
});

test("icon, title, description and actions render in their slots, and the action is reachable", () => {
  const view = render(<SyncAlert variant="error" className="my-alert" id="sync" />);
  const alert = view.getByRole("alert");
  assert.equal(alert.id, "sync", "DOM props pass through");
  assert.ok(alert.classList.contains("my-alert"), "className merges");
  const slots = [...alert.children].map((child) => child.getAttribute("data-slot"));
  assert.deepEqual(slots, ["alert-icon", "alert-title", "alert-description", "alert-actions"]);
  const icon = alert.querySelector('[data-slot="alert-icon"]')!;
  assert.equal(icon.getAttribute("aria-hidden"), "true", "the icon is decoration");
  assert.ok(icon.querySelector("svg"));
  assert.equal(view.getByText("Sync stopped").getAttribute("data-slot"), "alert-title");
  const actions = alert.querySelector('[data-slot="alert-actions"]')!;
  const retry = view.getByRole("button", { name: "Try again" });
  const link = view.getByRole("link", { name: "See what is waiting" });
  assert.ok(actions.contains(retry) && actions.contains(link));
  for (const control of [retry, link]) {
    assert.ok(control.tabIndex >= 0, "in the tab order");
    control.focus();
    assert.equal(document.activeElement, control);
  }
});

test("no icon leaves no icon slot; a bare svg child still works as shadcn's icon", () => {
  const plain = render(
    <Alert>
      <AlertTitle>Shared notebook</AlertTitle>
    </Alert>,
  );
  assert.equal(plain.container.querySelector('[data-slot="alert-icon"]'), null);
  plain.unmount();
  const bare = render(
    <Alert variant="success">
      <CircleAlertIcon />
      <AlertTitle>Export finished</AlertTitle>
    </Alert>,
  );
  const alert = bare.getByRole("status");
  assert.equal(alert.firstElementChild?.tagName.toLowerCase(), "svg");
  assert.ok(
    classTokens(alert).some((token) => token.startsWith("has-[>svg]:")),
    "the root lays out a bare svg as the icon",
  );
});

test("server markup equals the hydrated markup", async () => {
  const tree = (
    <>
      <SyncAlert variant="error" />
      <SyncAlert variant="warning" dir="rtl" />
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

test("right to left: the alert follows its host's direction and uses logical sides only", () => {
  const view = render(
    <div dir="rtl">
      <SyncAlert variant="warning" />
    </div>,
  );
  const alert = view.getByRole("status");
  assert.equal(alert.closest("[dir]")?.getAttribute("dir"), "rtl");
  assert.equal(alert.hasAttribute("dir"), false, "no direction of its own unless asked");
  view.unmount();
  const own = render(<SyncAlert variant="warning" dir="rtl" />);
  assert.equal(own.getByRole("status").getAttribute("dir"), "rtl");
  const physical =
    /(^|:)-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|text-left|text-right|float-left|float-right|scroll-ml|scroll-mr)(-|$)/;
  const offenders = classTokens(own.getByRole("status")).filter((token) => physical.test(token));
  assert.deepEqual(offenders, [], "start/end utilities instead of left/right");
});

test("every color comes from a theme token, so a theme restyles the alert", () => {
  const variants = ["info", "success", "warning", "error"] as const;
  const view = render(
    <>
      {variants.map((variant) => (
        <SyncAlert key={variant} variant={variant} />
      ))}
    </>,
  );
  const tokens = [...view.container.querySelectorAll('[data-slot="alert"]')].flatMap(classTokens);
  assert.ok(tokens.length > 20, "the alert is styled");
  const literal =
    /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(white|black)\b|-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/i;
  assert.deepEqual(
    tokens.filter((token) => literal.test(token)),
    [],
    "no literal or palette colors",
  );
  // Each tone is one custom property set from a theme token, which consumers can override.
  const tones = [...view.container.querySelectorAll('[data-slot="alert"]')].map((root) =>
    classTokens(root).find((token) => token.startsWith("[--fux-alert-tone:")),
  );
  assert.deepEqual(tones, [
    "[--fux-alert-tone:var(--signal)]",
    "[--fux-alert-tone:var(--success)]",
    "[--fux-alert-tone:var(--warning)]",
    "[--fux-alert-tone:var(--destructive)]",
  ]);
  // Arbitrary values only read custom properties.
  for (const token of tokens.filter((token) => /\[[^\]]*\(/.test(token)))
    for (const value of token.matchAll(/var\(([^),]+)/g))
      assert.match(value[1]!, /^--[a-z0-9-]+$/, `${token} reads a token`);
  // The tone a consumer sets replaces the kit's.
  const custom = render(<SyncAlert variant="info" className="[--fux-alert-tone:var(--chart-3)]" />);
  const customTones = classTokens(custom.container.querySelector('[data-slot="alert"]')!).filter(
    (token) => token.startsWith("[--fux-alert-tone:"),
  );
  assert.deepEqual(customTones, ["[--fux-alert-tone:var(--chart-3)]"]);
});

/** A full-page refusal: what can't be done here, why, and where to go instead. */
function ExpiredLink(props: React.ComponentProps<typeof Alert>) {
  return (
    <Alert size="page" variant="error" icon={<CircleAlertIcon />} {...props}>
      <AlertTitle asChild>
        <h1>This link expired</h1>
      </AlertTitle>
      <AlertDescription>
        Invitation links last 7 days. This one was sent on 3 March.
      </AlertDescription>
      <AlertActions>
        <a href="#request">Ask for a new link</a>
      </AlertActions>
    </Alert>
  );
}

test("alerts are default size unless asked; page size shows no icon, even one passed in", () => {
  const view = render(
    <>
      <SyncAlert variant="info" />
      <ExpiredLink />
      <Alert size="page" variant="info">
        <CircleAlertIcon />
        <AlertTitle>This task is already closed</AlertTitle>
      </Alert>
    </>,
  );
  const [plain, page, bare] = [...view.container.querySelectorAll('[data-slot="alert"]')];
  assert.equal(plain!.getAttribute("data-size"), "default");
  assert.ok(plain!.querySelector('[data-slot="alert-icon"]'), "default size keeps its icon");
  assert.equal(page!.getAttribute("data-size"), "page");
  assert.equal(page!.querySelector('[data-slot="alert-icon"]'), null, "the icon prop is dropped");
  assert.equal(page!.querySelector("svg"), null);
  const bareTokens = classTokens(bare!);
  assert.ok(bareTokens.includes("[&>svg]:hidden"), "a bare svg child is hidden");
  assert.ok(bareTokens.includes("has-[>svg]:grid-cols-[0_1fr]"), "and takes no column");
  assert.ok(!bareTokens.includes("has-[>svg]:grid-cols-[auto_1fr]"));
});

test("a page alert's title is a real heading at display size, its description at body size", () => {
  const view = render(<ExpiredLink />);
  const heading = view.getByRole("heading", { level: 1, name: "This link expired" });
  assert.equal(heading.getAttribute("data-slot"), "alert-title");
  assert.equal(heading.parentElement?.getAttribute("data-slot"), "alert");
  const title = classTokens(heading);
  assert.ok(title.includes("font-heading"), "the theme's heading font");
  assert.ok(title.includes("group-data-[size=page]/alert:text-2xl"), "display size on page");
  const description = classTokens(view.container.querySelector('[data-slot="alert-description"]')!);
  assert.ok(description.includes("group-data-[size=page]/alert:text-base/relaxed"), "body size");
  const root = classTokens(view.getByRole("alert"));
  assert.ok(root.includes("px-6") && root.includes("py-6"), "roomier padding");
  assert.ok(!root.includes("px-4") && !root.includes("py-3"), "the default padding is replaced");
  // A default-size title stays a div unless the consumer asks for a heading.
  const plain = render(<SyncAlert />);
  assert.equal(
    plain.container.querySelector('[data-slot="alert-title"]')?.tagName.toLowerCase(),
    "div",
  );
});

test("page alerts keep the tones' roles and the role override", () => {
  const cases = [
    ["error", "alert"],
    ["destructive", "alert"],
    ["info", "status"],
    ["default", "status"],
    ["success", "status"],
    ["warning", "status"],
  ] as const;
  for (const [variant, role] of cases) {
    const view = render(<ExpiredLink variant={variant} />);
    assert.equal(view.getByRole(role).getAttribute("data-size"), "page", `${variant} is ${role}`);
    view.unmount();
  }
  const override = render(<ExpiredLink variant="error" role="status" />);
  assert.ok(override.getByRole("status"));
});

test("page alerts: server markup equals hydrated, colors are tokens, sides are logical", async () => {
  const tree = (
    <>
      <ExpiredLink />
      <ExpiredLink variant="info" dir="rtl" />
    </>
  );
  const html = renderToString(tree);
  assert.equal(renderToString(tree), html);
  assert.match(html, /<h1 data-slot="alert-title"/);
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
    const tokens = [...host.querySelectorAll('[data-slot="alert"]')].flatMap(classTokens);
    const literal =
      /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(white|black)\b|-(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d/i;
    assert.deepEqual(
      tokens.filter((token) => literal.test(token)),
      [],
      "token colors only",
    );
    const physical =
      /(^|:)-?(ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|text-left|text-right)(-|$)/;
    assert.deepEqual(
      tokens.filter((token) => physical.test(token)),
      [],
      "logical sides only",
    );
  } finally {
    await act(async () => root?.unmount());
    host.remove();
  }
});

/*
 * Content that is not one of the alert's parts (a field, a command line) sits in the content
 * column with the parts. jsdom does no layout, so compile src/library.css exactly as the build
 * does and read which shipped rules match each child of the alert.
 */
const kitRoot = fileURLToPath(new URL("..", import.meta.url));
const shipped = execFileSync(
  process.execPath,
  [
    join(kitRoot, "node_modules/@tailwindcss/cli/dist/index.mjs"),
    "-i",
    "src/library.css",
    "--minify",
  ],
  {
    cwd: kitRoot,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
const shippedRules = [...shipped.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selector: match[1]!.trim(),
  body: match[2]!,
}));
/** The values the shipped stylesheet declares for one property on this element. */
function shippedValues(element: Element, property: string) {
  const declaration = new RegExp(`(?:^|;)${property}:([^;]+)`);
  return shippedRules.flatMap((rule) => {
    const value = declaration.exec(rule.body)?.[1];
    if (value == null) return [];
    try {
      return element.matches(rule.selector) ? [value] : [];
    } catch {
      return []; // at-rule preludes and selectors jsdom can't parse
    }
  });
}

/** A secret shown once, as an application would write it: the field and command line go straight in. */
function SecretAlert(props: React.ComponentProps<typeof Alert>) {
  return (
    <Alert variant="warning" {...props}>
      <AlertTitle>Save the signing secret now</AlertTitle>
      <AlertDescription>It is shown this once. Put it in your secret store.</AlertDescription>
      <Field label="Signing secret" readOnly value="whsec_5f2c9a" />
      <p className="font-mono text-xs">Rotated by avery@example.test</p>
      <CommandLine label="Set the secret" command="export SIGNING_SECRET=whsec_5f2c9a" />
      <AlertActions>
        <button type="button">I have saved it</button>
      </AlertActions>
    </Alert>
  );
}

test("content that is not a part lands in the content column, in source order, spaced like actions", () => {
  const cases = [
    ["default", true],
    ["default", false],
    ["page", true],
    ["page", false],
  ] as const;
  for (const variant of ["info", "success", "warning", "error"] as const) {
    for (const [size, withIcon] of cases) {
      const view = render(
        <SecretAlert
          variant={variant}
          size={size}
          icon={withIcon ? <CircleAlertIcon /> : undefined}
        />,
      );
      const alert = view.container.querySelector('[data-slot="alert"]')!;
      const label = `${variant}, ${size}, ${withIcon ? "icon" : "no icon"}`;
      const children = [...alert.children];
      const kinds = children.map(
        (child) => child.getAttribute("data-slot") ?? child.tagName.toLowerCase(),
      );
      assert.deepEqual(
        kinds,
        [
          ...(withIcon && size === "default" ? ["alert-icon"] : []),
          "alert-title",
          "alert-description",
          "div",
          "p",
          "command-line",
          "alert-actions",
        ],
        `${label}: the children keep their source order`,
      );
      for (const child of children) {
        const slot = child.getAttribute("data-slot");
        const columns = shippedValues(child, "grid-column-start");
        if (slot === "alert-icon") {
          assert.ok(!columns.includes("2"), `${label}: the icon keeps the icon column`);
          continue;
        }
        assert.ok(
          columns.includes("2"),
          `${label}: ${slot ?? child.tagName} is in the content column`,
        );
      }
      // A field, a line of text or a command line takes the space before it that actions take.
      const actions = alert.querySelector('[data-slot="alert-actions"]')!;
      const step = `calc(var(--spacing) * ${size === "page" ? 4 : 2})`;
      assert.ok(shippedValues(actions, "margin-top").includes(step), `${label}: actions ${step}`);
      for (const child of children) {
        if (child.getAttribute("data-slot")?.startsWith("alert-")) continue;
        assert.deepEqual(shippedValues(child, "margin-top"), [step], `${label}: ${child.tagName}`);
      }
      // The parts keep their own spacing.
      for (const slot of ["alert-title", "alert-description"])
        assert.deepEqual(
          shippedValues(alert.querySelector(`[data-slot="${slot}"]`)!, "margin-top"),
          [],
          `${label}: ${slot} has no margin`,
        );
      view.unmount();
    }
  }
});

test("a bare svg child stays the icon, and content after it goes to the content column", () => {
  const view = render(
    <Alert variant="error">
      <CircleAlertIcon />
      <AlertTitle>Deploy failed</AlertTitle>
      <CommandLine label="Retry the deploy" command="deploy --retry" />
    </Alert>,
  );
  const alert = view.getByRole("alert");
  const [svg, title, line] = [...alert.children];
  assert.equal(svg!.tagName.toLowerCase(), "svg");
  assert.ok(!shippedValues(svg!, "grid-column-start").includes("2"), "the svg is the icon");
  assert.ok(shippedValues(title!, "grid-column-start").includes("2"));
  assert.equal(line!.getAttribute("data-slot"), "command-line");
  assert.ok(shippedValues(line!, "grid-column-start").includes("2"), "the command line too");
});

test("content children change nothing about how the alert is announced", () => {
  const view = render(
    <>
      <SecretAlert variant="warning" />
      <SecretAlert variant="error" />
      <SecretAlert variant="info" role="note" />
    </>,
  );
  const roots = [...view.container.querySelectorAll('[data-slot="alert"]')];
  assert.deepEqual(
    roots.map((root) => root.getAttribute("role")),
    ["status", "alert", "note"],
  );
  const fields = view.getAllByLabelText("Signing secret");
  for (const [index, root] of roots.entries()) {
    assert.equal(root.hasAttribute("aria-describedby"), false);
    assert.equal(root.hasAttribute("aria-labelledby"), false);
    const field = root.querySelector("input")!;
    assert.equal(fields[index], field, "the field keeps its label");
    assert.ok(field.readOnly);
    assert.ok(root.querySelector('[role="group"][aria-label="Set the secret"]'));
  }
});
