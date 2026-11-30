// A virtualized Table with 10,000 rows in a real browser, on the built Studio gallery
// (`npm run docs:build` first). Scrolling, the sticky header, focus and timing need real layout.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import assert from "node:assert/strict";

const root = resolve("studio/dist");
const artifacts = resolve(process.env.BROWSER_ARTIFACTS ?? ".safe-tmp/table-browser");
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
const timings = {};
const check = (name, condition, detail) => {
  assert.ok(condition, `${name}${detail === undefined ? "" : `: ${JSON.stringify(detail)}`}`);
  checks.push(name);
};
const TABLE = 'table[aria-label="Ten thousand invoices"]';
/** What the table looks like now: mounted rows, scroll position and where the header sits. */
const read = (page) =>
  page.$eval(TABLE, (table) => {
    const box = table.closest(".fux-table-scroll");
    const rows = [...table.querySelectorAll("tbody tr.fux-table-row")];
    const head = table.querySelector("thead").getBoundingClientRect();
    const view = box.getBoundingClientRect();
    const active = document.activeElement?.closest?.("tr.fux-table-row");
    const activeBox = active?.getBoundingClientRect();
    return {
      mounted: rows.length,
      selected: rows.filter((row) => row.getAttribute("aria-selected") === "true").length,
      first: rows[0]?.getAttribute("aria-rowindex"),
      last: rows.at(-1)?.getAttribute("aria-rowindex"),
      rowHeights: [...new Set(rows.map((row) => Math.round(row.getBoundingClientRect().height)))],
      scrollTop: box.scrollTop,
      scrollHeight: box.scrollHeight,
      clientHeight: box.clientHeight,
      headTop: Math.round(head.top - view.top - box.clientTop),
      headHeight: Math.round(head.height),
      rowCount: table.getAttribute("aria-rowcount"),
      active: active?.querySelector("th")?.textContent ?? null,
      activeIndex: active?.getAttribute("aria-rowindex") ?? null,
      // A focused row is in view when it is below the sticky header and above the box's end.
      activeInView: activeBox
        ? activeBox.top >= head.bottom - 1 && activeBox.bottom <= view.bottom + 1
        : false,
      widths: [...table.querySelectorAll("thead th")].map((cell) =>
        Math.round(cell.getBoundingClientRect().width),
      ),
    };
  });
/** Two frames, so the scroll event and the render after it have both run. */
const settle = (page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH ?? "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const errors = [];
  for (const width of [1280, 375]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const at = `${width}px`;
    const started = Date.now();
    await page.goto(`${base}?Table#/components/Table`);
    await page.locator(TABLE).waitFor();
    timings[`${at} gallery page with the table, ms`] = Date.now() - started;
    await page.locator(TABLE).scrollIntoViewIfNeeded();

    const start = await read(page);
    check(`${at}: 10,000 rows mount a window`, start.mounted > 5 && start.mounted <= 40, start);
    check(`${at}: the table reports 10,001 rows`, start.rowCount === "10001", start);
    check(`${at}: the first data row is row 2`, start.first === "2", start);
    check(
      `${at}: the scroll height stands for every row`,
      start.scrollHeight === start.headHeight + 10_000 * 40,
      start,
    );
    check(`${at}: every row is 40px`, String(start.rowHeights) === "40", start);

    // Scroll to the middle, then the end: the window follows and the header stays on top.
    for (const [name, top] of [
      ["the middle", 200_000],
      ["the end", 1_000_000],
    ]) {
      await page.$eval(
        TABLE,
        (table, value) => (table.closest(".fux-table-scroll").scrollTop = value),
        top,
      );
      await settle(page);
      const now = await read(page);
      check(`${at}: at ${name} the DOM still holds a window`, now.mounted <= 41, now);
      check(`${at}: at ${name} the header sticks to the top`, now.headTop === 0, now);
      check(
        `${at}: at ${name} the columns keep their widths`,
        String(now.widths) === String(start.widths),
        { start: start.widths, now: now.widths },
      );
      if (name === "the end") check(`${at}: the last row is mounted`, now.last === "10001", now);
      else
        // The first mounted row is the tab stop, kept at row 2; the view is around row 5,000.
        check(`${at}: the middle rows are mounted`, Number(now.last) > 4900 && now.scrollTop, now);
    }

    // Keyboard: Home and End reach rows that were not mounted, in view under the header.
    await page.$eval(TABLE, (table) => (table.closest(".fux-table-scroll").scrollTop = 0));
    await settle(page);
    await page.locator(`${TABLE} tbody tr.fux-table-row`).first().click();
    let now = await read(page);
    check(`${at}: a click selects and focuses the row`, now.activeIndex === "2", now);
    await page.keyboard.press("End");
    await settle(page);
    now = await read(page);
    check(
      `${at}: End focuses the last row, in view`,
      now.activeIndex === "10001" && now.activeInView,
      now,
    );
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("PageUp");
    await settle(page);
    now = await read(page);
    const page1 = Math.floor((now.clientHeight - now.headHeight) / 40);
    check(
      `${at}: PageUp moves one page and keeps focus in view`,
      now.activeIndex === String(10_000 - page1) && now.activeInView,
      { ...now, page: page1 },
    );
    await page.keyboard.press("Home");
    await settle(page);
    now = await read(page);
    check(
      `${at}: Home focuses the first row, below the header`,
      now.activeIndex === "2" && now.activeInView && now.scrollTop === 0,
      now,
    );
    for (let step = 0; step < 30; step++) await page.keyboard.press("ArrowDown");
    await settle(page);
    now = await read(page);
    check(
      `${at}: ArrowDown walks past the first view and keeps focus in view`,
      now.activeIndex === "32" && now.activeInView,
      now,
    );

    // The focused row stays mounted when the view leaves it, so focus is not lost.
    await page.$eval(TABLE, (table) => (table.closest(".fux-table-scroll").scrollTop = 300_000));
    await settle(page);
    now = await read(page);
    check(
      `${at}: the focused row stays mounted out of view`,
      now.activeIndex === "32" && now.mounted <= 41,
      now,
    );

    // Select all: one keystroke, 10,000 rows, timed in the page.
    const selectAll = await page.evaluate(async (selector) => {
      const row = document.activeElement;
      const begun = performance.now();
      row.dispatchEvent(
        new KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true }),
      );
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const rows = [...document.querySelectorAll(`${selector} tbody tr.fux-table-row`)];
      return {
        ms: Math.round(performance.now() - begun),
        selected: rows.filter((item) => item.getAttribute("aria-selected") === "true").length,
        mounted: rows.length,
      };
    }, TABLE);
    timings[`${at} select all 10,000 rows, ms`] = selectAll.ms;
    check(
      `${at}: select all marks every mounted row within 500ms`,
      selectAll.selected === selectAll.mounted && selectAll.mounted > 5 && selectAll.ms < 500,
      selectAll,
    );

    // Sort 10,000 rows from the header, then scroll with everything selected.
    const sort = await page.evaluate(async (selector) => {
      const button = document.querySelector(`${selector} thead th button`);
      const begun = performance.now();
      button.click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return Math.round(performance.now() - begun);
    }, TABLE);
    timings[`${at} sort 10,000 rows, ms`] = sort;
    check(`${at}: sorting 10,000 rows takes under 1s`, sort < 1000, sort);
    const sweep = await page.evaluate(async (selector) => {
      const box = document.querySelector(selector).closest(".fux-table-scroll");
      let worst = 0;
      let most = 0;
      for (let step = 1; step <= 40; step++) {
        const begun = performance.now();
        box.scrollTop = step * 9_000;
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        worst = Math.max(worst, performance.now() - begun);
        most = Math.max(most, box.querySelectorAll("tbody tr.fux-table-row").length);
      }
      return { worst: Math.round(worst), most };
    }, TABLE);
    timings[`${at} slowest of 40 scroll jumps (two frames each), ms`] = sweep.worst;
    check(
      `${at}: 40 scroll jumps each settle within 200ms and never mount more than a window`,
      sweep.worst < 200 && sweep.most <= 41,
      sweep,
    );
    check(
      `${at}: the table fits the viewport and scrolls inside its own box`,
      await page.$eval(TABLE, (table) => {
        const box = table.closest(".fux-table-scroll").getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth;
      }),
    );
    await page
      .locator(TABLE)
      .locator("xpath=ancestor::div[contains(@class,'fux-table-scroll')]")
      .screenshot({ path: resolve(artifacts, `table-virtualized-${width}.png`) });
    await page.close();
  }
  assert.deepEqual(errors, []);
  checks.push("No browser page errors");
  await writeFile(
    resolve(artifacts, "results.json"),
    JSON.stringify({ checks, timings, browser: await browser.version() }, null, 2),
  );
  console.log(JSON.stringify({ checks: checks.length, timings, artifacts }, null, 2));
} finally {
  await browser?.close();
  await new Promise((done) => server.close(done));
}
