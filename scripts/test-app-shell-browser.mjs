// AppShell in a real browser, on the built Studio gallery (`npm run docs:build` first). Only a
// browser computes the container units the shell collapses by, and moves focus in and out of
// the drawer.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import assert from "node:assert/strict";

const root = resolve("studio/dist");
const artifacts = resolve(process.env.BROWSER_ARTIFACTS ?? ".safe-tmp/app-shell-browser");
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
const check = (name, condition, detail) => {
  assert.ok(condition, `${name}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
  checks.push(name);
};
// By selector, not role: while the modal drawer is open the page behind it is inert.
const menuButton = '.fux-app-shell-menu button[aria-label="Open navigation"]';
/** Waits for the drawer to be open and at rest: in the viewport, the same box on two frames. */
const shown = async (drawer) => {
  await drawer.waitFor();
  await drawer.evaluate(
    (element) =>
      new Promise((done) => {
        let last = "";
        const frame = () => {
          const rect = element.getBoundingClientRect();
          const now = `${rect.x},${rect.y},${rect.width}`;
          const inView = rect.x >= -0.5 && rect.right <= document.documentElement.clientWidth + 0.5;
          if (inView && now === last) done();
          else {
            last = now;
            requestAnimationFrame(frame);
          }
        };
        frame();
      }),
  );
};
/** The shell's parts as the browser lays them out. */
const layout = (shell) =>
  shell.evaluate((element) => {
    const box = (node) => {
      if (!node) return null;
      const rect = node.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right };
    };
    const sidebar = element.querySelector(".fux-app-shell-sidebar");
    const menu = element.querySelector(".fux-app-shell-menu button");
    return {
      collapsed: element.getAttribute("data-collapsed"),
      shell: box(element),
      sidebar: box(sidebar),
      header: box(element.querySelector(".fux-app-shell-header")),
      main: box(element.querySelector(".fux-app-shell-main")),
      menuShown: Boolean(menu && menu.getBoundingClientRect().width > 0),
      mainOverflow: getComputedStyle(element.querySelector(".fux-app-shell-main")).overflowY,
    };
  });
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const errors = [];
  for (const scheme of ["light", "dark"])
    for (const width of [1280, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: scheme,
        reducedMotion: "reduce",
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript((theme) => localStorage.setItem("theme", theme), scheme);
      const at = `${width}px ${scheme}`;
      await page.goto(`${base}?AppShell#/components/AppShell`);
      const card = page.locator('article[id="family-AppShell"]');
      const shells = card.locator(".fux-app-shell");
      await shells.first().waitFor();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("#family-AppShell .fux-app-shell")].every((shell) =>
          shell.hasAttribute("data-collapsed"),
        ),
      );

      // The first shell fills the card; the second sits in a 24rem box whatever the viewport.
      const first = await layout(shells.nth(0));
      const narrow = await layout(shells.nth(1));
      if (width === 1280) {
        check(
          `${at}: a shell at least collapseBelow wide shows its sidebar beside the content`,
          first.collapsed === "false" &&
            Math.abs(first.sidebar.width - 176) <= 1 &&
            first.sidebar.right <= first.main.x + 1 &&
            Math.abs(first.sidebar.height - first.shell.height) <= 1 &&
            !first.menuShown,
          first,
        );
        check(
          `${at}: the header sits over the main area, which scrolls on its own`,
          first.header.y < first.main.y &&
            Math.abs(first.header.x - first.main.x) <= 1 &&
            first.mainOverflow === "auto" &&
            Math.abs(first.header.height + first.main.height - first.shell.height) <= 1,
          first,
        );
      } else {
        check(
          `${at}: a shell narrower than collapseBelow has no sidebar in the page`,
          first.collapsed === "true" &&
            first.sidebar === null &&
            first.menuShown &&
            Math.abs(first.main.width - first.shell.width) <= 1,
          first,
        );
      }
      check(
        `${at}: the shell collapses by its own width, not the viewport's`,
        narrow.collapsed === "true" &&
          narrow.sidebar === null &&
          narrow.menuShown &&
          narrow.shell.width < 640 &&
          Math.abs(narrow.main.width - narrow.shell.width) <= 1,
        narrow,
      );
      check(
        `${at}: nothing scrolls sideways`,
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      );

      // The drawer: open from the menu button, Escape closes it and focus comes back.
      const menu = shells.nth(1).locator(menuButton);
      await menu.scrollIntoViewIfNeeded();
      await menu.focus();
      await page.keyboard.press("Enter");
      const drawer = page.locator('[data-slot="drawer-content"]');
      await shown(drawer);
      const opened = await drawer.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const sidebar = element.querySelector(".fux-app-shell-sidebar");
        return {
          direction: element.getAttribute("data-direction"),
          x: rect.x,
          label: document.getElementById(element.getAttribute("aria-labelledby"))?.textContent,
          links: sidebar?.querySelectorAll("a[href]").length,
          sidebarWidth: sidebar?.getBoundingClientRect().width,
          width: rect.width,
          focusInside: element.contains(document.activeElement),
        };
      });
      check(
        `${at}: the menu button opens the sidebar in a drawer from the left`,
        opened.direction === "left" &&
          Math.abs(opened.x) <= 1 &&
          opened.label === "Navigation" &&
          opened.links === 4 &&
          Math.abs(opened.sidebarWidth - opened.width) <= 2 &&
          opened.focusInside,
        opened,
      );
      check(
        `${at}: the menu button reports the open drawer`,
        (await menu.getAttribute("aria-expanded")) === "true",
      );
      await drawer.screenshot({ path: resolve(artifacts, `drawer-${width}-${scheme}.png`) });
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "detached" });
      check(
        `${at}: Escape closes the drawer and focus returns to the menu button`,
        await menu.evaluate((element) => document.activeElement === element),
      );

      // Following a link in the drawer closes it.
      await menu.click();
      await shown(drawer);
      await drawer.locator("a[href]").nth(1).click();
      await drawer.waitFor({ state: "detached" });
      check(`${at}: following a link in the drawer closes it`, true);
      await page.goto(`${base}?AppShell#/components/AppShell`);
      await shells.first().waitFor();

      // Right to left: the sidebar is on the right, and the drawer comes from the right.
      await page.evaluate(() => (document.documentElement.dir = "rtl"));
      await page.waitForTimeout(100);
      if (width === 1280) {
        const rtl = await layout(shells.nth(0));
        check(
          `${at}: in RTL the sidebar is at the inline start, on the right`,
          rtl.sidebar.x >= rtl.main.right - 1,
          rtl,
        );
      }
      const rtlMenu = shells.nth(1).locator(menuButton);
      await rtlMenu.scrollIntoViewIfNeeded();
      await rtlMenu.click();
      await shown(drawer);
      const rtlDrawer = await drawer.evaluate((element) => ({
        direction: element.getAttribute("data-direction"),
        right: element.getBoundingClientRect().right,
        viewport: document.documentElement.clientWidth,
      }));
      check(
        `${at}: in RTL the drawer comes from the right`,
        rtlDrawer.direction === "right" && Math.abs(rtlDrawer.right - rtlDrawer.viewport) <= 1,
        rtlDrawer,
      );
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "detached" });
      await card.screenshot({ path: resolve(artifacts, `app-shell-rtl-${width}-${scheme}.png`) });

      // Widening a collapsed shell with its drawer open closes the drawer and restores the sidebar.
      if (width === 390) {
        await page.evaluate(() => (document.documentElement.dir = "ltr"));
        const firstMenu = shells.nth(0).locator(menuButton);
        await firstMenu.scrollIntoViewIfNeeded();
        await firstMenu.click();
        await shown(drawer);
        await page.setViewportSize({ width: 1280, height: 900 });
        await drawer.waitFor({ state: "detached" });
        await page.waitForFunction(
          () =>
            document
              .querySelector("#family-AppShell .fux-app-shell")
              ?.getAttribute("data-collapsed") === "false",
        );
        const widened = await layout(shells.nth(0));
        check(
          `${at}: widening closes the drawer and puts the sidebar back in the page`,
          widened.sidebar !== null && widened.sidebar.width > 100 && !widened.menuShown,
          widened,
        );
      }
      await page.close();
    }

  // Before any script runs, the stylesheet alone hides the sidebar or the menu button.
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
  page.on("pageerror", (error) => errors.push(error.message));
  const stylesheet = await readFile(resolve("dist/library.css"), "utf8");
  const markup = (width) =>
    `<div style="inline-size:${width}px;block-size:300px"><div class="fux-app-shell" id="s${width}">` +
    `<span class="fux-app-shell-probe"></span><aside class="fux-app-shell-sidebar">Side</aside>` +
    `<header class="fux-app-shell-header"><span class="fux-app-shell-menu"><button style="inline-size:32px">M</button></span>Title</header>` +
    `<main class="fux-app-shell-main">Main</main></div></div>`;
  await page.setContent(
    `<!doctype html><html><head><style>${stylesheet}</style></head><body>${markup(900)}${markup(768)}${markup(767)}</body></html>`,
  );
  const unscripted = await page.evaluate(() =>
    [900, 768, 767].map((width) => {
      const shell = document.getElementById(`s${width}`);
      const size = (selector) => shell.querySelector(selector).getBoundingClientRect().width;
      return {
        width,
        sidebar: size(".fux-app-shell-sidebar"),
        menu: size(".fux-app-shell-menu"),
        probe: size(".fux-app-shell-probe"),
        main: size(".fux-app-shell-main"),
        rule: getComputedStyle(shell.querySelector(".fux-app-shell-main")).borderInlineStartWidth,
      };
    }),
  );
  check(
    "no script: at and above collapseBelow (48rem) the sidebar is 15rem and the menu button has no room",
    unscripted
      .slice(0, 2)
      .every(
        (shell) =>
          shell.sidebar === 240 &&
          shell.menu === 0 &&
          shell.probe === 1 &&
          shell.rule === "1px" &&
          shell.main === shell.width - 240,
      ),
    unscripted,
  );
  check(
    "no script: one pixel below collapseBelow the sidebar has no room and the menu button shows",
    unscripted[2].sidebar === 0 &&
      unscripted[2].menu === 32 &&
      unscripted[2].probe === 0 &&
      unscripted[2].rule === "0px" &&
      unscripted[2].main === 767,
    unscripted,
  );
  await page.close();

  assert.deepEqual(errors, []);
  checks.push("No browser page errors");
  await writeFile(
    resolve(artifacts, "results.json"),
    JSON.stringify({ checks, browser: await browser.version() }, null, 2),
  );
  console.log(JSON.stringify({ checks: checks.length, artifacts }, null, 2));
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
