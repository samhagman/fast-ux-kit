// `chrome="none"` on Machine Graph and Machine Tree in a real browser, on the built Studio
// (`npm run docs:build` first): the machine is whole and centred in its box at desktop and phone
// widths, light and dark, left to right and right to left, on a plain ground (no dot grid, no React
// Flow attribution); it refits when the box resizes; the wheel and a drag stay the page's. The graph
// is one named image with no tab stops. The tree is one named group whose only tab stops are its
// fold buttons, and folding a container refits it, still whole and centred. The full graph shows no
// React Flow credit either, at desktop or phone width. In both, a graph box draws no "STATE" or
// "FINAL"; a state with metadata draws its kind's icon, name and summary in Machine Tree's tint.
// The inspector's state list and the phone's peek bar follow the same rule, and no compound box
// draws "COMPOUND". A state an inspection observes draws the observation's status beside its name.
// Two graphs (or two trees) on one page repeat no element id, and each graph's arrows end in its own
// arrowheads.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import assert from "node:assert/strict";

const root = resolve("studio/dist");
const artifacts = resolve(
  process.env.BROWSER_ARTIFACTS ?? ".safe-tmp/machine-presentation-browser",
);
await mkdir(artifacts, { recursive: true });
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
const server = createServer(async (request, response) => {
  try {
    const pathname = new URL(request.url, "http://localhost").pathname;
    const file = resolve(
      root,
      `.${decodeURIComponent(pathname === "/" ? "/index.html" : pathname)}`,
    );
    if (!file.startsWith(root + sep)) {
      response.writeHead(403).end();
      return;
    }
    const bytes = await readFile(file);
    response
      .writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" })
      .end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}/`;
let browser;
const checks = [];
// A failed check is recorded and the run carries on, so one run reports every failure; it fails at the end.
const failures = [];
const check = (name, condition, detail) => {
  if (condition) checks.push(name);
  else {
    const failure = `${name}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`;
    failures.push(failure);
    console.error(`FAIL ${failure}`);
  }
};

/** How the picture sits in its box: the gaps on each side, in screen px. */
const placement = (page, box, content) =>
  page.evaluate(
    ([boxSelector, contentSelector]) => {
      const outer = document.querySelector(boxSelector).getBoundingClientRect();
      const parts = [...document.querySelectorAll(contentSelector)]
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width && rect.height);
      const left = Math.min(...parts.map((r) => r.left));
      const right = Math.max(...parts.map((r) => r.right));
      const top = Math.min(...parts.map((r) => r.top));
      const bottom = Math.max(...parts.map((r) => r.bottom));
      return {
        parts: parts.length,
        left: Math.round(left - outer.left),
        right: Math.round(outer.right - right),
        top: Math.round(top - outer.top),
        bottom: Math.round(outer.bottom - bottom),
      };
    },
    [box, content],
  );
const centred = (gaps, margin) =>
  gaps.parts > 0 &&
  Math.min(gaps.left, gaps.right, gaps.top, gaps.bottom) >= margin &&
  Math.abs(gaps.left - gaps.right) <= 2 &&
  Math.abs(gaps.top - gaps.bottom) <= 2;

/** Waits until the selector's box and transform stop changing (layout passes, the reveal fade). */
async function settled(page, selector) {
  let last = "";
  for (let i = 0; i < 40; i++) {
    const now = await page.evaluate((s) => {
      const element = document.querySelector(s);
      return element
        ? JSON.stringify([
            element.getBoundingClientRect(),
            element.style.transform,
            getComputedStyle(element).opacity,
          ])
        : "";
    }, selector);
    if (now && now === last) return;
    last = now;
    await page.waitForTimeout(150);
  }
}

/** Wheels and drags over the picture: neither is prevented, and the picture does not move. */
async function staysStill(page, picture, moving) {
  const centre = await page.locator(picture).evaluate((element) => {
    const r = element.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const before = await page.locator(moving).evaluate((element) => element.getAttribute("style"));
  await page.evaluate(() => {
    window.__wheels = [];
    window.addEventListener("wheel", (event) => window.__wheels.push(event.defaultPrevented), {
      passive: true,
    });
  });
  await page.mouse.move(centre.x, centre.y);
  await page.mouse.wheel(0, 240);
  await page.mouse.down();
  await page.mouse.move(centre.x + 80, centre.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after = await page.locator(moving).evaluate((element) => element.getAttribute("style"));
  const wheels = await page.evaluate(() => window.__wheels);
  return { moved: before !== after, wheels };
}

/**
 * Tabs from the page's own Presentation button, twelve times: what focus lands on inside the
 * picture, as "tag name" (a fold button reads "button Fold Preparing").
 */
async function tabStops(page, picture) {
  await page.getByRole("button", { name: "Presentation" }).focus();
  const inside = [];
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    const stop = await page.evaluate((s) => {
      const active = document.activeElement;
      if (!active || !document.querySelector(s).contains(active)) return null;
      return `${active.tagName.toLowerCase()} ${active.getAttribute("aria-label") ?? ""}`.trim();
    }, picture);
    if (stop) inside.push(stop);
  }
  return inside;
}

/** The ground behind the machine: no background image, and the same colour as the surface token. */
const ground = (page, selector) =>
  page.evaluate((s) => {
    const element = document.querySelector(s);
    const probe = document.createElement("div");
    probe.style.background = "var(--surface)";
    element.appendChild(probe);
    const surface = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const style = getComputedStyle(element);
    return { image: style.backgroundImage, color: style.backgroundColor, surface };
  }, selector);

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const errors = [];
  for (const dir of ["ltr", "rtl"])
    for (const scheme of ["light", "dark"])
      for (const width of [1280, 375]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          colorScheme: scheme,
          reducedMotion: "reduce",
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
        const at = `${width}px ${scheme} ${dir}`;
        const query = `?chrome=none${dir === "rtl" ? "&dir=rtl" : ""}`;

        /* ── Machine Graph ── */
        const graph = '[data-slot="machine-graph"][data-chrome="none"]';
        await page.goto(`${base}${query}#/machine-graph`);
        await page.locator(`${graph} .react-flow__node`).first().waitFor();
        await settled(page, `${graph} .react-flow__viewport`);
        const graphChrome = await page.evaluate(
          (g) =>
            [
              "[data-mv-toolbar]",
              "[data-mv-statusbar]",
              "aside[aria-label=Inspector]",
              ".react-flow__minimap",
              "[data-mv-occluder]",
              "[data-mv-overflow]",
              "[data-slot=machine-peek]",
              "[data-slot=machine-sheet-host]",
            ].filter((s) => document.querySelector(g).querySelector(s)),
          graph,
        );
        check(`${at}: graph shows only the machine`, graphChrome.length === 0, graphChrome);
        const graphMarks = await page.evaluate(
          (g) => ({
            attribution: document.querySelectorAll(`${g} .react-flow__attribution`).length,
            pattern: document.querySelectorAll(`${g} .react-flow__background, ${g} pattern`).length,
          }),
          graph,
        );
        check(
          `${at}: graph has no React Flow attribution`,
          graphMarks.attribution === 0,
          graphMarks,
        );
        check(`${at}: graph has no dot grid`, graphMarks.pattern === 0, graphMarks);
        const graphGround = await ground(page, `${graph} .react-flow`);
        check(
          `${at}: graph sits on the plain surface`,
          graphGround.image === "none" && graphGround.color === graphGround.surface,
          graphGround,
        );
        const graphGaps = await placement(page, graph, `${graph} .react-flow__node`);
        check(`${at}: graph is whole and centred in its box`, centred(graphGaps, 16), graphGaps);
        const graphName = await page
          .getByRole("img", { name: "Release approval statechart" })
          .count();
        check(`${at}: graph is one image named "Release approval statechart"`, graphName === 1);
        const graphText = await page
          .locator(graph)
          .evaluate(
            (element) =>
              document.getElementById(element.getAttribute("aria-describedby"))?.textContent,
          );
        check(
          `${at}: graph is described in words`,
          /states: Draft, Review/.test(graphText ?? "") &&
            / from Draft to Review/.test(graphText ?? ""),
          graphText,
        );
        const graphStops = await tabStops(page, graph);
        check(`${at}: graph has no tab stops`, graphStops.length === 0, graphStops);
        const graphStill = await staysStill(page, graph, `${graph} .react-flow__viewport`);
        check(
          `${at}: graph lets the wheel and a drag through, and does not move`,
          !graphStill.moved && graphStill.wheels.length > 0 && graphStill.wheels.every((p) => !p),
          graphStill,
        );
        await page
          .locator(graph)
          .screenshot({ path: resolve(artifacts, `graph-${width}-${scheme}-${dir}.png`) });
        // The box resizes (the window does): the machine is refitted, still whole and centred.
        await page.setViewportSize({ width: width === 1280 ? 900 : 340, height: 700 });
        await page.waitForTimeout(300);
        await settled(page, `${graph} .react-flow__viewport`);
        const resized = await placement(page, graph, `${graph} .react-flow__node`);
        check(`${at}: graph refits when its box resizes`, centred(resized, 16), resized);
        await page.setViewportSize({ width, height: 900 });

        /* ── Machine Tree ── */
        const tree = '[data-slot="machine-tree"][data-chrome="none"]';
        await page.goto(`${base}${query}#/machine-tree`);
        await page.locator(`${tree} [data-mt-fit]`).waitFor();
        await settled(page, `${tree} [data-mt-fit]`);
        const treeChrome = await page.evaluate(
          (t) =>
            ["[data-mt-toolbar]", "[data-slot=machine-sheet-host]", "[role=tree]"].filter((s) =>
              document.querySelector(t).querySelector(s),
            ),
          tree,
        );
        check(`${at}: tree shows only the machine`, treeChrome.length === 0, treeChrome);
        const canvas = `${tree} [data-mt-canvas]`;
        // Measured against the tree's own box, which clips: a canvas taller than the box would hide
        // the bottom of a picture that is "centred" in the canvas.
        const treeGaps = await placement(page, tree, `${tree} [data-mt-fit]`);
        check(`${at}: tree is whole and centred in its box`, centred(treeGaps, 0), treeGaps);
        const scale = await page
          .locator(`${tree} [data-mt-fit]`)
          .evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
        check(`${at}: tree is never enlarged`, scale > 0 && scale <= 1, scale);
        const treeName = await page
          .getByRole("group", { name: "Parallel launch readiness state hierarchy" })
          .count();
        const treeImage = await page.getByRole("img", { name: /state hierarchy$/ }).count();
        check(
          `${at}: tree is one group named "Parallel launch readiness state hierarchy", not an image`,
          treeName === 1 && treeImage === 0,
          { treeName, treeImage },
        );
        const treeText = await page
          .locator(tree)
          .evaluate(
            (element) =>
              document.getElementById(element.getAttribute("aria-describedby"))?.textContent,
          );
        check(
          `${at}: tree is described in words`,
          /states: Preparing, Connection/.test(treeText ?? ""),
          treeText,
        );
        const treeGround = await ground(page, canvas);
        check(
          `${at}: tree sits on the plain surface, no dot grid`,
          treeGround.image === "none" && treeGround.color === treeGround.surface,
          treeGround,
        );
        const treeStops = await tabStops(page, tree);
        check(
          `${at}: Tab reaches only the tree's fold buttons, each once`,
          treeStops.length > 0 &&
            treeStops.every((stop) => /^button (Fold|Unfold) \S/.test(stop)) &&
            new Set(treeStops).size === treeStops.length,
          treeStops,
        );
        const treeStill = await staysStill(page, canvas, `${tree} [data-mt-fit]`);
        const scrolled = await page.locator(canvas).evaluate((element) => element.scrollTop);
        check(
          `${at}: tree lets the wheel and a drag through, and does not scroll or move`,
          !treeStill.moved && scrolled === 0 && treeStill.wheels.every((p) => !p),
          { ...treeStill, scrolled },
        );
        await page
          .locator(tree)
          .screenshot({ path: resolve(artifacts, `tree-${width}-${scheme}-${dir}.png`) });
        await page.setViewportSize({ width: width === 1280 ? 900 : 340, height: 700 });
        await page.waitForTimeout(300);
        await settled(page, `${tree} [data-mt-fit]`);
        const treeResized = await placement(page, tree, `${tree} [data-mt-fit]`);
        check(`${at}: tree refits when its box resizes`, centred(treeResized, 0), treeResized);
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(300);
        await settled(page, `${tree} [data-mt-fit]`);

        // Fold a container with a click: the outline changes, and is refitted whole and centred.
        const size = () =>
          page
            .locator(`${tree} [data-mt-fit]`)
            .evaluate((element) => [element.offsetWidth, element.offsetHeight].join("x"));
        const before = await size();
        const foldPreparing = page.getByRole("button", { name: "Fold Preparing" });
        check(
          `${at}: tree's Preparing has a fold button, expanded`,
          (await foldPreparing.getAttribute("aria-expanded")) === "true",
        );
        await foldPreparing.click();
        await settled(page, `${tree} [data-mt-fit]`);
        const unfold = page.getByRole("button", { name: "Unfold Preparing" });
        const folded = {
          expanded: await unfold.getAttribute("aria-expanded"),
          before,
          after: await size(),
          inside: await page
            .locator(`${tree} [data-mt-fit]`)
            .evaluate((element) => element.textContent.includes("Loading settings")),
        };
        check(
          `${at}: a click folds Preparing: "Unfold Preparing", collapsed, its inside hidden`,
          folded.expanded === "false" && folded.before !== folded.after && !folded.inside,
          folded,
        );
        const foldedGaps = await placement(page, tree, `${tree} [data-mt-fit]`);
        const foldedScale = await page
          .locator(`${tree} [data-mt-fit]`)
          .evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
        check(
          `${at}: folded, the tree is refitted whole and centred, never enlarged`,
          centred(foldedGaps, 0) && foldedScale > 0 && foldedScale <= 1,
          { ...foldedGaps, scale: foldedScale },
        );
        const scrolledFolded = await page.locator(canvas).evaluate((element) => element.scrollTop);
        check(`${at}: folding scrolls nothing`, scrolledFolded === 0, scrolledFolded);
        await page
          .locator(tree)
          .screenshot({ path: resolve(artifacts, `tree-folded-${width}-${scheme}-${dir}.png`) });
        // And with the keyboard: Enter on the focused button unfolds it again.
        await unfold.focus();
        await page.keyboard.press("Enter");
        await settled(page, `${tree} [data-mt-fit]`);
        const reopened = page.getByRole("button", { name: "Fold Preparing" });
        check(
          `${at}: Enter on "Unfold Preparing" opens it again, refitted`,
          (await reopened.getAttribute("aria-expanded")) === "true" &&
            (await size()) === before &&
            centred(await placement(page, tree, `${tree} [data-mt-fit]`), 0),
        );
        await page.close();
      }

  /*
   * A chromeless tree in a box with no height (a grid cell sized by its content): it is scaled by
   * the box's width only, never by its own height, and the box takes the outline's height at that
   * scale. The demo's fixed-height box is made auto-height before the app mounts, 410 px wide (the
   * stacked, narrow layout) or the column's full width, so the first layout is already in that box.
   */
  for (const [name, boxWidth] of [
    ["410px box", "410px"],
    ["wide box", "auto"],
  ])
    for (const machine of ["release", "launch"]) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
        reducedMotion: "reduce",
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript((width) => {
        const style = document.createElement("style");
        style.textContent = `[data-demo-presentation=tree] figure > div:first-child {
          height: auto !important; width: ${width}; align-self: start; }`;
        // As soon as <head> exists, before the page's (deferred) module script mounts the app, so
        // its first layout is already in this box.
        const watch = new MutationObserver(() => {
          if (!document.head) return;
          document.head.append(style);
          watch.disconnect();
        });
        watch.observe(document, { childList: true, subtree: true });
      }, boxWidth);
      const at = `auto-height ${name}, ${machine}`;
      const tree = '[data-slot="machine-tree"][data-chrome="none"]';
      await page.goto(`${base}?chrome=none&machine=${machine}#/machine-tree`);
      await page.locator(`${tree} [data-mt-fit]`).waitFor();
      await settled(page, `${tree} [data-mt-fit]`);
      const measureAuto = () =>
        page.evaluate((t) => {
          const root = document.querySelector(t);
          const box = root.parentElement;
          const canvas = root.querySelector("[data-mt-canvas]");
          const fit = root.querySelector("[data-mt-fit]");
          return {
            boxWidth: Math.round(box.getBoundingClientRect().width),
            boxHeight: Math.round(box.getBoundingClientRect().height),
            canvasWidth: canvas.clientWidth,
            canvasHeight: canvas.clientHeight,
            naturalWidth: fit.offsetWidth,
            naturalHeight: fit.offsetHeight,
            scale: new DOMMatrix(getComputedStyle(fit).transform).a,
          };
        }, tree);
      const fitsWidthOnly = (m) => {
        const expected = Math.min(1, m.canvasWidth / m.naturalWidth);
        return (
          Math.abs(m.scale - expected) < 0.005 &&
          Math.abs(m.canvasHeight - m.naturalHeight * m.scale) <= 2 &&
          // The canvas is laid out at the box's width (less the root's 1px borders), not the picture's.
          Math.abs(m.canvasWidth - (m.boxWidth - 2)) <= 1
        );
      };
      const first = await measureAuto();
      check(
        `${at}: scaled by width only, and the box takes the outline's height`,
        fitsWidthOnly(first),
        first,
      );
      // Release's outline is under 408px wide, so in either box it is drawn at its own size.
      if (machine === "release")
        check(
          `${at}: the outline fits the width at its own size (scale 1)`,
          first.scale === 1,
          first,
        );
      check(
        `${at}: the outline is whole in its box`,
        centred(await placement(page, tree, `${tree} [data-mt-fit]`), 0),
      );
      await page.screenshot({
        path: resolve(artifacts, `auto-height-${machine}-${name.split(" ")[0]}.png`),
        fullPage: true,
      });
      if (machine === "launch") {
        // Folding shrinks the outline and the box with it; unfolding grows both back.
        await page.getByRole("button", { name: "Fold Preparing" }).click();
        await settled(page, `${tree} [data-mt-fit]`);
        const folded = await measureAuto();
        check(
          `${at}: after a fold, still by width only, the box as tall as the outline`,
          fitsWidthOnly(folded) && folded.naturalHeight < first.naturalHeight,
          folded,
        );
        await page.getByRole("button", { name: "Unfold Preparing" }).click();
        await settled(page, `${tree} [data-mt-fit]`);
        const unfolded = await measureAuto();
        check(
          `${at}: unfolding grows the box back to the outline's full height`,
          fitsWidthOnly(unfolded) && Math.abs(unfolded.canvasHeight - first.canvasHeight) <= 2,
          unfolded,
        );
      }
      await page.close();
    }

  /*
   * What a graph box says about its kind, on the incident example (an agent run, a question for a
   * person, plain states and a final state), full and chromeless, desktop and phone, light and dark.
   * No box draws "STATE" or "FINAL"; a state with metadata draws its kind's icon, name and summary
   * in the same tint Machine Tree uses for it; screen readers still hear what each node is.
   */
  const kindTint = {};
  for (const scheme of ["light", "dark"]) {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      colorScheme: scheme,
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
    await page.goto(`${base}?machine=incident#/machine-tree`);
    await page.locator('[data-slot="machine-tree"] [data-mt-meta="person"]').first().waitFor();
    kindTint[scheme] = await page.evaluate(() =>
      Object.fromEntries(
        ["person", "agent"].map((icon) => [
          icon,
          getComputedStyle(
            document.querySelector(`[data-slot="machine-tree"] [data-mt-meta="${icon}"] b`),
          ).color,
        ]),
      ),
    );
    await page.close();
  }
  for (const chrome of ["full", "none"])
    for (const scheme of ["light", "dark"])
      for (const width of [1280, 375]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          colorScheme: scheme,
          reducedMotion: "reduce",
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
        const at = `node kinds, chrome=${chrome}, ${width}px ${scheme}`;
        const view =
          chrome === "none"
            ? '[data-slot="machine-graph"][data-chrome="none"]'
            : '[data-slot="machine-graph"]:not([data-chrome])';
        await page.goto(
          `${base}?machine=incident${chrome === "none" ? "&chrome=none" : ""}#/machine-graph`,
        );
        await page.locator(`${view} .react-flow__node[data-id="incident-review"]`).waitFor();
        await settled(page, `${view} .react-flow__viewport`);
        const boxes = await page.evaluate((v) => {
          const root = document.querySelector(v);
          return [...root.querySelectorAll(".react-flow__node")]
            .filter((node) => node.getAttribute("aria-label"))
            .map((node) => {
              const brief = node.querySelector("[data-mt-meta]");
              const kind = brief?.querySelector("b");
              const outer = node.getBoundingClientRect();
              const inner = brief?.getBoundingClientRect();
              return {
                id: node.dataset.id,
                // innerText applies text-transform, so this is the words as drawn (ASK, not Ask).
                text: node.innerText.replace(/\s+/g, " ").trim(),
                label: node.getAttribute("aria-label"),
                meta: brief?.dataset.mtMeta ?? null,
                icon: !!brief?.querySelector("svg"),
                tint: kind ? getComputedStyle(kind).color : null,
                muted: brief
                  ? getComputedStyle(brief).color
                  : getComputedStyle(node.querySelector("span") ?? node).color,
                inside:
                  !inner ||
                  (inner.left >= outer.left - 0.5 &&
                    inner.right <= outer.right + 0.5 &&
                    inner.bottom <= outer.bottom + 0.5),
              };
            });
        }, view);
        const byId = Object.fromEntries(boxes.map((box) => [box.id, box]));
        const worded = boxes.filter((box) => /\b(STATE|FINAL)\b/.test(box.text));
        check(`${at}: no box draws STATE or FINAL`, worded.length === 0, worded);
        check(
          `${at}: a plain state and a final state draw only their names`,
          byId["incident-work"]?.text === "Investigating" &&
            byId["incident-done"]?.text === "Resolved",
          [byId["incident-work"]?.text, byId["incident-done"]?.text],
        );
        const review = byId["incident-review"];
        const triage = byId["incident-triage"];
        check(
          `${at}: Human review draws its person icon, ASK and the summary`,
          review?.meta === "person" &&
            review.icon &&
            /\bASK the on-call lead approves\b/.test(review.text),
          review,
        );
        check(
          `${at}: Classifying draws its agent icon, AGENT and the summary`,
          triage?.meta === "agent" &&
            triage.icon &&
            /\bAGENT a mock agent rates the report\b/.test(triage.text),
          triage,
        );
        check(
          `${at}: ASK and AGENT take Machine Tree's tints, not the muted text colour`,
          review?.tint === kindTint[scheme].person &&
            triage?.tint === kindTint[scheme].agent &&
            review.tint !== review.muted &&
            triage.tint !== review.tint,
          { review: review?.tint, triage: triage?.tint, tree: kindTint[scheme] },
        );
        check(
          `${at}: the metadata line sits inside its box`,
          boxes.every((box) => box.inside),
          boxes.filter((box) => !box.inside),
        );
        check(
          `${at}: accessible names still say what each node is`,
          review?.label === "Human review, state, Ask: the on-call lead approves, 2 outgoing" &&
            /^Classifying, state, Agent: a mock agent rates the report, /.test(
              triage?.label ?? "",
            ) &&
            /^Resolved, final state, /.test(byId["incident-done"]?.label ?? "") &&
            /^Investigating, state, /.test(byId["incident-work"]?.label ?? ""),
          boxes.map((box) => box.label),
        );
        await page
          .locator(view)
          .screenshot({ path: resolve(artifacts, `kinds-${chrome}-${width}-${scheme}.png`) });
        await page.close();
      }
  /*
   * The observed state's word, on Studio's synthetic run (`?inspect=1`): an observation with status
   * "waiting" marks Awaiting approval and Queued for dispatch, two parallel leaves. Each draws
   * WAITING beside its name, inside its header, in its live name's colour, with `data-status`; no
   * other box draws a word; each accessible name says "active, waiting"; and a picture's description
   * says where the run is.
   */
  for (const chrome of ["full", "none"])
    for (const scheme of ["light", "dark"])
      for (const width of [1280, 375]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          colorScheme: scheme,
          reducedMotion: "reduce",
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
        const at = `running word, chrome=${chrome}, ${width}px ${scheme}`;
        const view =
          chrome === "none"
            ? '[data-slot="machine-graph"][data-chrome="none"]'
            : '[data-slot="machine-graph"]:not([data-chrome])';
        await page.goto(
          `${base}?inspect=1${chrome === "none" ? "&chrome=none" : ""}#/machine-graph`,
        );
        await page.locator(`${view} .react-flow__node[data-id="waiting"]`).waitFor();
        await settled(page, `${view} .react-flow__viewport`);
        const seen = await page.evaluate((v) => {
          const root = document.querySelector(v);
          const boxes = [...root.querySelectorAll(".react-flow__node")]
            .filter((node) => node.getAttribute("aria-label"))
            .map((node) => {
              const word = node.querySelector("[data-status]");
              const name = node.querySelector("span[title]");
              const outer = node.getBoundingClientRect();
              const rect = word?.getBoundingClientRect();
              const head = word?.parentElement.getBoundingClientRect();
              return {
                id: node.dataset.id,
                label: node.getAttribute("aria-label"),
                status: word?.dataset.status ?? null,
                // innerText applies text-transform: the word as drawn.
                drawn: word?.innerText ?? null,
                colour: word ? getComputedStyle(word).color : null,
                nameColour: name ? getComputedStyle(name).color : null,
                inside:
                  !rect ||
                  (rect.left >= outer.left - 0.5 &&
                    rect.right <= outer.right + 0.5 &&
                    rect.top >= head.top - 0.5 &&
                    rect.bottom <= head.bottom + 0.5),
              };
            });
          const described = root.getAttribute("aria-describedby");
          return {
            boxes,
            description: described ? document.getElementById(described)?.textContent : null,
          };
        }, view);
        const byId = Object.fromEntries(seen.boxes.map((box) => [box.id, box]));
        const live = ["waiting", "queued"].map((id) => byId[id]);
        check(
          `${at}: Awaiting approval and Queued for dispatch draw WAITING beside their names`,
          live.every((box) => box?.status === "waiting" && box.drawn === "WAITING"),
          live,
        );
        check(
          `${at}: no other box draws a status word`,
          seen.boxes.filter((box) => box.status).length === 2,
          seen.boxes.filter((box) => box.status).map((box) => box.id),
        );
        check(
          `${at}: the word sits in its box's header`,
          live.every((box) => box?.inside),
          live,
        );
        check(
          `${at}: the word takes the live name's colour`,
          live.every((box) => box?.colour && box.colour === box.nameColour),
          live.map((box) => [box?.colour, box?.nameColour]),
        );
        check(
          `${at}: the accessible names say active and waiting`,
          byId.waiting?.label ===
            "Awaiting approval, state, approval, active, waiting, 1 outgoing, in Review" &&
            /^Queued for dispatch, state, invoke, active, waiting, /.test(
              byId.queued?.label ?? "",
            ) &&
            !/active/.test(byId.review?.label ?? ""),
          seen.boxes.map((box) => box.label),
        );
        if (chrome === "none")
          check(
            `${at}: the description says where the run is`,
            / Now in Awaiting approval and Queued for dispatch: waiting\.$/.test(
              seen.description ?? "",
            ),
            seen.description,
          );
        await page
          .locator(view)
          .screenshot({ path: resolve(artifacts, `running-${chrome}-${width}-${scheme}.png`) });
        await page.close();
      }
  /*
   * The full view with the inspector open, on the incident example: the state list says no STATE,
   * FINAL or COMPOUND; Resolved keeps its ring; Human review and Classifying show their kind's icon
   * and word in Machine Tree's tints; each row still says what the state is to a screen reader. On
   * a phone the inspector is the sheet, expanded; the read-only peek bar follows the same rule.
   */
  for (const scheme of ["light", "dark"])
    for (const width of [1280, 375]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
      const at = `inspector, ${width}px ${scheme}`;
      const view = '[data-slot="machine-graph"]:not([data-chrome])';
      await page.goto(`${base}?machine=incident#/machine-graph`);
      await page.locator(`${view} .react-flow__node[data-id="incident-review"]`).waitFor();
      await settled(page, `${view} .react-flow__viewport`);
      if (width === 375) {
        await page.locator(`${view} [data-slot=machine-peek]`).click();
        await page.getByRole("button", { name: /^Expand / }).click();
        await page.waitForTimeout(500);
      }
      const inspector = `${view} [data-slot=machine-inspector]`;
      await page.locator(`${inspector} ul > li > button`).first().waitFor();
      const rows = await page.locator(`${inspector} ul > li > button`).evaluateAll((buttons) =>
        Object.fromEntries(
          buttons.map((row) => {
            const tag = row.querySelector("[data-mt-meta] b");
            return [
              row.querySelector("span.truncate").textContent,
              {
                // Drawn words (innerText applies text-transform), without the screen-reader words.
                shown: [...row.children]
                  .filter((child) => !child.classList.contains("sr-only"))
                  .map((child) => child.innerText)
                  .join(" ")
                  .replace(/\s+/g, " ")
                  .trim(),
                heard: row.textContent.replace(/\s+/g, " ").trim(),
                ring: !!row.querySelector("svg.lucide-circle-dot"),
                meta: row.querySelector("[data-mt-meta]")?.dataset.mtMeta ?? null,
                icon: !!row.querySelector("[data-mt-meta] svg"),
                tint: tag ? getComputedStyle(tag).color : null,
              },
            ];
          }),
        ),
      );
      const worded = Object.values(rows).filter((row) =>
        /\b(STATE|FINAL|COMPOUND)\b/.test(row.shown),
      );
      check(
        `${at}: the state list draws no STATE, FINAL or COMPOUND`,
        Object.keys(rows).length === 5 && worded.length === 0,
        rows,
      );
      check(
        `${at}: plain states draw their names; Resolved its ring and name`,
        rows.Investigating?.shown === "Investigating" &&
          rows.Resolved?.shown === "Resolved" &&
          rows.Resolved.ring,
        [rows.Investigating, rows.Resolved],
      );
      check(
        `${at}: Human review and Classifying show their kind's icon and word, in the tree's tints`,
        rows["Human review"]?.shown === "Human review ASK" &&
          rows["Human review"].meta === "person" &&
          rows["Human review"].icon &&
          rows["Human review"].tint === kindTint[scheme].person &&
          /^Classifying (START )?AGENT$/.test(rows.Classifying?.shown ?? "") &&
          rows.Classifying.tint === kindTint[scheme].agent,
        [rows["Human review"], rows.Classifying, kindTint[scheme]],
      );
      check(
        `${at}: each row still says what the state is to a screen reader`,
        /, final state$/.test(rows.Resolved?.heard ?? "") &&
          /, state, Ask: the on-call lead approves$/.test(rows["Human review"]?.heard ?? ""),
        [rows.Resolved?.heard, rows["Human review"]?.heard],
      );
      await page.screenshot({
        path: resolve(artifacts, `inspector-full-${width}-${scheme}.png`),
      });
      await page.close();
    }
  // The phone's read-only peek bar: the selected state's name and only what its shape doesn't say.
  for (const [id, shown, heard] of [
    ["incident-review", "Human review ASK", "Human review, state, Ask: the on-call lead approves"],
    ["incident-done", "Resolved", "Resolved, final state"],
    ["incident-work", "Investigating", "Investigating, state"],
  ]) {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const view = '[data-slot="machine-graph"]:not([data-chrome])';
    await page.goto(`${base}?machine=incident&readonly=1#/machine-graph`);
    await page.locator(`${view} .react-flow__node[data-id="${id}"]`).waitFor();
    await settled(page, `${view} .react-flow__viewport`);
    // Resolved sits under the peek bar at this width: select by the node's own click, not a hit test.
    await page.locator(`${view} .react-flow__node[data-id="${id}"]`).dispatchEvent("click");
    await page.waitForTimeout(300);
    const bar = await page.locator(`${view} [data-slot=machine-peek]`).evaluate((button) => ({
      shown: button.innerText.replace(/\s+/g, " ").trim(),
      label: button.getAttribute("aria-label"),
      ring: !!button.querySelector("svg.lucide-circle-dot"),
      meta: button.querySelector("[data-mt-meta]")?.dataset.mtMeta ?? null,
    }));
    check(
      `peek bar, ${id}: draws "${shown}" and is named "${heard}, open inspector"`,
      bar.shown === shown &&
        bar.label === `${heard}, open inspector` &&
        bar.ring === (id === "incident-done") &&
        bar.meta === (id === "incident-review" ? "person" : null),
      bar,
    );
    if (id === "incident-review")
      await page.screenshot({ path: resolve(artifacts, "peek-bar-375-light.png") });
    await page.close();
  }
  /*
   * A timed transition, on the incident example (Human review → Investigating, `after: "30m"`):
   * its arrow is dashed, its chip draws the timer icon before "after 30m", both carry
   * data-timed="30m", and its name says "after 30 minutes". Full view at 1280 and 375, light and
   * dark; the chromeless description says it too; the inspector shows the delay in its After field.
   */
  for (const scheme of ["light", "dark"])
    for (const width of [1280, 375]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
      const at = `timed transition, ${width}px ${scheme}`;
      const view = '[data-slot="machine-graph"]:not([data-chrome])';
      await page.goto(`${base}?machine=incident#/machine-graph`);
      await page.locator(`${view} .react-flow__node[data-id="incident-review"]`).waitFor();
      await settled(page, `${view} .react-flow__viewport`);
      const timed = await page.evaluate((v) => {
        const root = document.querySelector(v);
        const edge = root.querySelector('.react-flow__edge[data-id="incident-unanswered"]');
        const path = edge?.querySelector("path[data-timed]");
        const chip = root.querySelector('[data-mv-chip="incident-unanswered"]');
        const plain = root.querySelector('.react-flow__edge[data-id="incident-approved"]');
        const icon = chip?.querySelector("svg");
        return {
          edge: edge?.getAttribute("data-timed") ?? null,
          name: edge?.getAttribute("aria-label") ?? null,
          dash: path ? getComputedStyle(path).strokeDasharray : null,
          chip: chip?.getAttribute("data-timed") ?? null,
          chipText: chip?.innerText.replace(/\s+/g, " ").trim() ?? null,
          chipName: chip?.getAttribute("aria-label") ?? null,
          clock: !!icon?.classList.contains("lucide-clock"),
          iconFirst: !!icon && chip.firstElementChild === icon,
          plainTimed: plain?.hasAttribute("data-timed") ?? null,
          plainDashed: plain
            ? [...plain.querySelectorAll("path")].some(
                (p) => getComputedStyle(p).strokeDasharray !== "none",
              )
            : null,
        };
      }, view);
      check(
        `${at}: the edge and its chip carry data-timed="30m"; no other edge does`,
        timed.edge === "30m" && timed.chip === "30m" && timed.plainTimed === false,
        timed,
      );
      check(
        `${at}: the arrow is dashed; an event arrow is not`,
        /^7(px)?,? 3(px)?$/.test(timed.dash ?? "") && timed.plainDashed === false,
        timed,
      );
      check(
        `${at}: the chip draws the timer icon, then "after 30m"`,
        timed.clock && timed.iconFirst && timed.chipText === "after 30m",
        timed,
      );
      check(
        `${at}: the edge and the chip say "after 30 minutes"`,
        timed.name === "after 30 minutes: Human review to Investigating" &&
          timed.chipName === "Select transition after 30 minutes",
        timed,
      );
      await page
        .locator(view)
        .screenshot({ path: resolve(artifacts, `timed-${width}-${scheme}.png`) });
      if (width === 1280 && scheme === "light") {
        // Selecting the chip opens it in the inspector: the delay in its own After field.
        await page.locator(`${view} [data-mv-chip="incident-unanswered"]`).dispatchEvent("click");
        const inspector = `${view} [data-slot=machine-inspector]`;
        const after = page.locator(inspector).getByLabel("After", { exact: true });
        await after.waitFor();
        const fields = {
          after: await after.inputValue(),
          event: await page.locator(inspector).getByLabel("Event", { exact: true }).inputValue(),
          placeholder: await page
            .locator(inspector)
            .getByLabel("Event", { exact: true })
            .getAttribute("placeholder"),
        };
        check(
          "timed transition, inspector: After shows 30m; Event is empty and says it fires on after 30m",
          fields.after === "30m" && fields.event === "" && fields.placeholder === "after 30m",
          fields,
        );
        await page
          .locator(inspector)
          .screenshot({ path: resolve(artifacts, "timed-inspector-1280-light.png") });
      }
      await page.close();
    }
  {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const view = '[data-slot="machine-graph"][data-chrome="none"]';
    await page.goto(`${base}?machine=incident&chrome=none#/machine-graph`);
    await page.locator(`${view} .react-flow__node[data-id="incident-review"]`).waitFor();
    const description = await page.evaluate((v) => {
      const root = document.querySelector(v);
      return document.getElementById(root.getAttribute("aria-describedby"))?.textContent ?? "";
    }, view);
    check(
      'timed transition, chrome=none: the description says "after 30 minutes from Human review to Investigating"',
      description.includes("after 30 minutes from Human review to Investigating") &&
        !/\balways from Human review\b/.test(description),
      description,
    );
    await page.close();
  }
  // Machine Tree reads the same field: the trial's "after 14d" route draws the same timer icon.
  {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}?machine=trial#/machine-tree`);
    const tree = '[data-slot="machine-tree"]:not([data-chrome])';
    await page.locator(`${tree} [data-timed]`).first().waitFor();
    const route = await page.evaluate((t) => {
      const pill = document.querySelector(`${t} [data-timed]`);
      const item = pill?.closest("[data-mt-item]");
      return {
        timed: pill?.getAttribute("data-timed"),
        text: pill?.innerText.replace(/\s+/g, " ").trim(),
        clock: !!pill?.querySelector("svg.lucide-clock"),
        name: item?.getAttribute("aria-label") ?? "",
      };
    }, tree);
    check(
      'timed route, tree: the timer icon, "after 14d", and "after 14 days" to a screen reader',
      route.timed === "14d" &&
        route.text === "after 14d" &&
        route.clock &&
        route.name.startsWith("after 14 days, to Expired"),
      route,
    );
    await page.locator(tree).screenshot({ path: resolve(artifacts, "timed-tree-1280-light.png") });
    await page.close();
  }

  // The support example: a compound box draws no COMPOUND.
  {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}?machine=support#/machine-graph`);
    const view = '[data-slot="machine-graph"]:not([data-chrome])';
    await page.locator(`${view} .react-flow__node[data-id="support-open"]`).waitFor();
    await settled(page, `${view} .react-flow__viewport`);
    const header = await page
      .locator(`${view} .react-flow__node[data-id="support-open"]`)
      .evaluate((node) => node.innerText.split("\n")[0].trim());
    check("node kinds, support: the compound box draws only its name", header === "Open case", {
      header,
    });
    // The submachine: its box's stacked-squares icon also marks its row in the state list, and the
    // box and the row both say "submachine" to a screen reader.
    const icon = "svg.lucide-square-stack";
    const sub = await page
      .locator(`${view} .react-flow__node[data-id="support-specialist"]`)
      .evaluate(
        (node, icon) => ({
          icon: !!node.querySelector(icon),
          label: node.getAttribute("aria-label"),
        }),
        icon,
      );
    const subRow = await page
      .locator(`${view} [data-slot=machine-inspector] ul > li > button`)
      .filter({ hasText: "Specialist process" })
      .evaluate(
        (row, icon) => ({
          icon: !!row.querySelector(icon),
          dot: !!row.querySelector("span.rounded-full"),
          // Drawn words, without the screen-reader words.
          shown: [...row.children]
            .filter((child) => !child.classList.contains("sr-only"))
            .map((child) => child.innerText)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim(),
          heard: row.textContent.replace(/\s+/g, " ").trim(),
        }),
        icon,
      );
    check(
      "node kinds, support: the submachine's row shows its box's icon, not a dot",
      sub.icon && subRow.icon && !subRow.dot && subRow.shown === "Specialist process",
      { sub, subRow },
    );
    check(
      'node kinds, support: the submachine\'s box and row both say "submachine state"',
      /^Specialist process, submachine state, /.test(sub.label ?? "") &&
        /Specialist process, submachine state$/.test(subRow.heard),
      { sub, subRow },
    );
    await page.locator(view).screenshot({ path: resolve(artifacts, "kinds-support-full.png") });
    await page.close();
  }
  // The support example on a phone: the peek bar shows the submachine's icon and says "submachine".
  {
    const page = await browser.newPage({
      viewport: { width: 375, height: 812 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const view = '[data-slot="machine-graph"]:not([data-chrome])';
    await page.goto(`${base}?machine=support&readonly=1#/machine-graph`);
    const node = `${view} .react-flow__node[data-id="support-specialist"]`;
    await page.locator(node).waitFor();
    await settled(page, `${view} .react-flow__viewport`);
    await page.locator(node).dispatchEvent("click");
    await page.waitForTimeout(300);
    const bar = await page.locator(`${view} [data-slot=machine-peek]`).evaluate((button) => ({
      shown: button.innerText.replace(/\s+/g, " ").trim(),
      label: button.getAttribute("aria-label"),
      icon: !!button.querySelector("svg.lucide-square-stack"),
    }));
    check(
      'peek bar, support-specialist: draws its icon and name and is named "Specialist process, submachine state, open inspector"',
      bar.icon &&
        bar.shown === "Specialist process" &&
        bar.label === "Specialist process, submachine state, open inspector",
      bar,
    );
    await page.screenshot({ path: resolve(artifacts, "peek-bar-submachine-375-light.png") });
    await page.close();
  }
  // The launch example: a parallel container keeps its PARALLEL tag, its final states draw no word.
  {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}?machine=launch#/machine-graph`);
    const view = '[data-slot="machine-graph"]:not([data-chrome])';
    await page.locator(`${view} .react-flow__node[data-id="launch-active"]`).waitFor();
    await settled(page, `${view} .react-flow__viewport`);
    const launch = await page.evaluate(
      (v) =>
        Object.fromEntries(
          [...document.querySelector(v).querySelectorAll(".react-flow__node[aria-label]")].map(
            (node) => [node.dataset.id, node.innerText.replace(/\s+/g, " ").trim()],
          ),
        ),
      view,
    );
    check(
      "node kinds, launch: the parallel container keeps PARALLEL",
      /\bPARALLEL\b/.test(launch["launch-active"] ?? ""),
      launch,
    );
    check(
      "node kinds, launch: its final states draw only their names",
      launch["launch-done"] === "Launched" && launch["launch-loaded"] === "Settings ready",
      launch,
    );
    await page.locator(view).screenshot({ path: resolve(artifacts, "kinds-launch-full.png") });
    await page.close();
  }

  // Two canvases on one page (`?pair`): no element id repeats anywhere on the page, and each view's
  // references (arrowheads, dot grid, descriptions) resolve inside that same view. Each graph still
  // draws its arrows, each ending in its own arrowhead.
  for (const [route, slot] of [
    ["machine-graph", "machine-graph"],
    ["machine-tree", "machine-tree"],
  ])
    for (const scheme of ["light", "dark"])
      for (const width of [1280, 375]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          colorScheme: scheme,
          reducedMotion: "reduce",
        });
        page.on("pageerror", (error) => errors.push(error.message));
        await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
        const at = `${route} ${width}px ${scheme}`;
        await page.goto(`${base}?pair#/${route}`);
        const views = `[data-slot="${slot}"]`;
        await page.waitForFunction((v) => document.querySelectorAll(v).length === 2, views);
        if (slot === "machine-graph") {
          await page.waitForFunction(
            (v) =>
              [...document.querySelectorAll(v)].every((view) =>
                view.querySelector(".react-flow__edge path[marker-end]"),
              ),
            views,
          );
          await settled(page, `${views} .react-flow__viewport`);
        } else await page.locator(`${views} [role=tree]`).first().waitFor();
        const audit = await page.evaluate((v) => {
          const counts = new Map();
          for (const element of document.querySelectorAll("[id]"))
            counts.set(element.id, (counts.get(element.id) ?? 0) + 1);
          const repeated = [...counts].filter(([, n]) => n > 1).map(([id, n]) => `${id}×${n}`);
          const idrefs = ["aria-describedby", "aria-labelledby", "aria-controls"];
          const urls = ["marker-start", "marker-end", "fill", "stroke", "mask", "clip-path"];
          const views = [...document.querySelectorAll(v)].map((view) => {
            const stray = [];
            const own = (id) => {
              const target = document.getElementById(id);
              return !!target && view.contains(target);
            };
            for (const element of [view, ...view.querySelectorAll("*")]) {
              for (const name of idrefs)
                for (const id of (element.getAttribute(name) ?? "").split(/\s+/).filter(Boolean))
                  if (!own(id)) stray.push(`${name}=${id}`);
              for (const name of urls) {
                const match = /url\(['"]?#([^'")]+)['"]?\)/.exec(element.getAttribute(name) ?? "");
                if (match && !own(match[1])) stray.push(`${name}=${match[1]}`);
              }
            }
            // Drawn arrows: each visible edge path ends in a marker of this view that has a head.
            const arrows = [...view.querySelectorAll(".react-flow__edge path[marker-end]")].filter(
              (path) =>
                path.getBoundingClientRect().width + path.getBoundingClientRect().height > 0,
            );
            const headless = arrows.filter((path) => {
              const id = /url\(['"]?#([^'")]+)/.exec(path.getAttribute("marker-end"))?.[1];
              const marker = id && document.getElementById(id);
              return !(marker && view.contains(marker) && marker.querySelector("path[d]"));
            }).length;
            const markers = [...view.querySelectorAll("marker[id]")].map((m) => m.id);
            return { stray, arrows: arrows.length, headless, markers };
          });
          return { ids: counts.size, repeated, views };
        }, views);
        check(`two canvases, ${at}: no id repeats on the page`, audit.repeated.length === 0, {
          ids: audit.ids,
          repeated: audit.repeated,
        });
        check(
          `two canvases, ${at}: each view's references resolve inside that view`,
          audit.views.every((view) => view.stray.length === 0),
          audit.views.map((view) => view.stray),
        );
        if (slot === "machine-graph") {
          check(
            `two canvases, ${at}: both draw arrows, each ending in its own arrowhead`,
            audit.views.every((view) => view.arrows > 0 && view.headless === 0),
            audit.views.map(({ arrows, headless }) => ({ arrows, headless })),
          );
          const [a, b] = audit.views.map((view) => view.markers);
          check(
            `two canvases, ${at}: the two views' arrowheads are different elements`,
            a.length > 0 && b.length > 0 && !a.some((id) => b.includes(id)),
            { a, b },
          );
        }
        await page.screenshot({ path: resolve(artifacts, `pair-${route}-${width}-${scheme}.png`) });
        await page.close();
      }

  // Control: the full view does capture the wheel (it zooms), so the checks above are not vacuous.
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}#/machine-graph`);
  const full = '[data-slot="machine-graph"]:not([data-chrome])';
  await page.locator(`${full} .react-flow__node`).first().waitFor();
  await settled(page, `${full} .react-flow__viewport`);
  const fullWheel = await staysStill(
    page,
    `${full} [data-mv-column]`,
    `${full} .react-flow__viewport`,
  );
  check(
    // Captured: the wheel never reaches the page (React Flow stops it), or arrives prevented.
    "control: the full view captures the wheel and moves",
    fullWheel.moved && (fullWheel.wheels.length === 0 || fullWheel.wheels.some((p) => p)),
    fullWheel,
  );
  const peek = await page.locator(`${full} [data-mv-toolbar]`).count();
  check("control: the full view has its toolbar", peek === 1);
  const fullMarks = await page.evaluate(
    (g) => ({
      grid: document.querySelectorAll(`${g} .react-flow__background`).length,
    }),
    full,
  );
  check("control: the full graph keeps its dot grid", fullMarks.grid === 1, fullMarks);
  // No React Flow credit anywhere in the full view: not its attribution panel, not a link, not text.
  const credits = (g) =>
    page.evaluate((g) => {
      const view = document.querySelector(g);
      return {
        attribution: view.querySelectorAll(".react-flow__attribution").length,
        links: [...view.querySelectorAll("a[href]")].filter((a) =>
          /reactflow|xyflow/i.test(a.getAttribute("href") ?? ""),
        ).length,
        text: /react\s*flow/i.test(view.innerText),
      };
    }, g);
  const desktopCredits = await credits(full);
  check(
    "the full graph at 1280px shows no React Flow credit",
    desktopCredits.attribution === 0 && desktopCredits.links === 0 && !desktopCredits.text,
    desktopCredits,
  );
  await page
    .locator(full)
    .screenshot({ path: resolve(artifacts, "control-graph-full-1280-light.png") });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(400);
  check(
    "control: the full view at 375px is the phone shell (peek bar)",
    (await page.locator(`${full} [data-slot=machine-peek]`).count()) === 1,
  );
  const phoneCredits = await credits(full);
  check(
    "the full graph at 375px shows no React Flow credit, in its status bar or anywhere",
    phoneCredits.attribution === 0 && phoneCredits.links === 0 && !phoneCredits.text,
    phoneCredits,
  );
  await page
    .locator(full)
    .screenshot({ path: resolve(artifacts, "control-graph-full-375-light.png") });
  // Control: the full tree keeps its dot grid and its navigable tree.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}#/machine-tree`);
  const fullTree = '[data-slot="machine-tree"]:not([data-chrome])';
  await page.locator(`${fullTree} [role=tree]`).waitFor();
  const fullTreeGround = await ground(page, `${fullTree} [data-mt-canvas]`);
  check(
    "control: the full tree keeps its dot grid",
    fullTreeGround.image.includes("radial-gradient"),
    fullTreeGround,
  );
  await page.close();

  check("No browser page errors", errors.length === 0, errors);
  await writeFile(
    resolve(artifacts, "results.json"),
    JSON.stringify({ checks, failures, browser: await browser.version() }, null, 2),
  );
  console.log(
    JSON.stringify({ checks: checks.length, failures: failures.length, artifacts }, null, 2),
  );
  assert.deepEqual(failures, [], `${failures.length} check(s) failed`);
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
