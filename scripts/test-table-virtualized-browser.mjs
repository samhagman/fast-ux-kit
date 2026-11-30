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

    // The checkbox column on 10,000 virtualized rows.
    const PICK = 'table[aria-label="Ten thousand invoices to pick from"]';
    await page.locator(PICK).scrollIntoViewIfNeeded();
    const boxes = (selector) =>
      page.$eval(selector, (table) => {
        const all = table.querySelector('thead [role="checkbox"]');
        const rows = [...table.querySelectorAll('tbody tr.fux-table-row [role="checkbox"]')];
        // The indicator holds a check, then a dash; only one of them shows.
        const [tick, dash] = all.querySelectorAll('[data-slot="checkbox-indicator"] svg');
        const shows = (icon) => Boolean(icon && icon.getBoundingClientRect().width > 0);
        const cell = rows[0].closest("td").getBoundingClientRect();
        return {
          all: all.getAttribute("aria-checked"),
          dash: shows(dash) && !shows(tick),
          checked: rows.filter((box) => box.getAttribute("aria-checked") === "true").length,
          mounted: rows.length,
          cell: { width: Math.round(cell.width), height: Math.round(cell.height) },
          widths: [...table.querySelectorAll("thead th")].map((th) =>
            Math.round(th.getBoundingClientRect().width),
          ),
        };
      });
    const before = await boxes(PICK);
    check(
      `${at}: a checkbox per mounted row, and select all unchecked`,
      before.mounted > 5 && before.mounted <= 40 && before.all === "false",
      before,
    );
    check(
      `${at}: the checkbox cell is a full row high and at least 44px wide`,
      before.cell.height === 40 && before.cell.width >= 44,
      before.cell,
    );
    // A tap on the cell, away from the box itself, ticks the row.
    const firstCell = page.locator(`${PICK} tbody tr.fux-table-row td.fux-table-select`).first();
    await firstCell.click({ position: { x: 4, y: 4 } });
    await settle(page);
    let ticked = await boxes(PICK);
    check(
      `${at}: a tap on the checkbox cell ticks the row, and select all shows a dash`,
      ticked.checked === 1 && ticked.all === "mixed" && ticked.dash,
      ticked,
    );
    check(
      `${at}: the ticked row takes focus`,
      await page.evaluate(
        (selector) =>
          document.activeElement?.closest("table") === document.querySelector(selector) &&
          document.activeElement?.matches("tr.fux-table-row"),
        PICK,
      ),
    );
    await page.locator(`${PICK} tbody tr.fux-table-row [role="checkbox"]`).nth(1).click();
    await settle(page);
    ticked = await boxes(PICK);
    check(`${at}: a second tick adds to the first`, ticked.checked === 2, ticked);
    const pickAll = await page.evaluate(async (selector) => {
      const all = document.querySelector(`${selector} thead [role="checkbox"]`);
      const begun = performance.now();
      all.click();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      return Math.round(performance.now() - begun);
    }, PICK);
    timings[`${at} select all 10,000 rows from the header checkbox, ms`] = pickAll;
    let all = await boxes(PICK);
    check(
      `${at}: the header checkbox selects every row within 500ms`,
      all.all === "true" && all.checked === all.mounted && pickAll < 500,
      { ...all, ms: pickAll },
    );
    await page.$eval(PICK, (table) => (table.closest(".fux-table-scroll").scrollTop = 200_000));
    await settle(page);
    all = await boxes(PICK);
    check(
      `${at}: rows mounted further down are ticked too, and the columns hold their widths`,
      all.checked === all.mounted && String(all.widths) === String(before.widths),
      { before: before.widths, now: all.widths, checked: all.checked, mounted: all.mounted },
    );
    await page.locator(`${PICK} thead [role="checkbox"]`).click();
    await settle(page);
    all = await boxes(PICK);
    check(`${at}: the header checkbox again clears them`, all.checked === 0, all);
    check(
      `${at}: the checkbox table fits the viewport`,
      await page.$eval(PICK, (table) => {
        const box = table.closest(".fux-table-scroll").getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth;
      }),
    );

    // Rows that open (`onRowAction`): a click on a row, away from its checkbox, opens it and
    // leaves the selection; End then Enter opens the last of 10,000 rows.
    const status = () =>
      page.$eval(
        PICK,
        (table) =>
          table.closest(".component-fixture")?.querySelector(".fixture-status")?.textContent,
      );
    const inView = await page.$eval(PICK, (table) => {
      const head = table.querySelector("thead").getBoundingClientRect();
      const view = table.closest(".fux-table-scroll").getBoundingClientRect();
      const rows = [...table.querySelectorAll("tbody tr.fux-table-row")];
      return rows.findIndex((row) => {
        const box = row.getBoundingClientRect();
        return box.top >= head.bottom && box.bottom <= view.bottom;
      });
    });
    const target = page.locator(`${PICK} tbody tr.fux-table-row`).nth(inView);
    const name = await target.locator("th").textContent();
    const cursor = await target.evaluate((row) => getComputedStyle(row).cursor);
    await target.locator("td:not(.fux-table-select)").first().click();
    await settle(page);
    const opened = { status: await status(), ...(await boxes(PICK)), cursor };
    check(
      `${at}: a click on a row opens it, with a pointer, and leaves the selection`,
      opened.status === `Opened ${name}` && opened.checked === 0 && cursor === "pointer",
      { name, ...opened },
    );
    await page.keyboard.press("End");
    await settle(page);
    const end = await page.evaluate((selector) => {
      const row = document.activeElement?.closest?.("tr.fux-table-row");
      const head = document.querySelector(`${selector} thead`).getBoundingClientRect();
      const view = document.querySelector(selector).closest(".fux-table-scroll");
      const box = row?.getBoundingClientRect();
      return {
        inTable: row?.closest("table") === document.querySelector(selector),
        name: row?.querySelector("th")?.textContent,
        index: row?.getAttribute("aria-rowindex"),
        inView: box
          ? box.top >= head.bottom - 1 && box.bottom <= view.getBoundingClientRect().bottom + 1
          : false,
      };
    }, PICK);
    await page.keyboard.press("Enter");
    await settle(page);
    const entered = { ...end, status: await status(), checked: (await boxes(PICK)).checked };
    check(
      `${at}: Enter opens the row End reached, in view, and does not select it`,
      end.inTable &&
        end.index === "10001" &&
        end.inView &&
        entered.status === `Opened ${end.name}` &&
        entered.checked === 0,
      entered,
    );
    await page.locator(`${PICK} tbody tr.fux-table-row [role="checkbox"]`).first().click();
    await page
      .locator(PICK)
      .locator("xpath=ancestor::div[contains(@class,'fux-table-scroll')]")
      .screenshot({ path: resolve(artifacts, `table-selection-${width}.png`) });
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
