#!/usr/bin/env node
/**
 * Playwright verification against vite preview of dist/.
 * Viewports: 1440×900 desktop, 390×844 mobile.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const dist = join(root, "dist");
const artifacts = join(root, "artifacts");
mkdirSync(artifacts, { recursive: true });

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/ missing — run npm run build first");
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ged": "text/plain; charset=utf-8",
  ".map": "application/json",
};

function serveDist(port) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      let path = decodeURIComponent((req.url ?? "/").split("?")[0]);
      if (path === "/") path = "/index.html";
      const file = join(dist, path.replace(/^\//, ""));
      if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      const body = readFileSync(file);
      res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    });
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

const BAD_TEXT = /\b(undefined|null|N\/A)\b/;
const errors = [];

async function checkPage(page, label) {
  const text = await page.locator("body").innerText();
  if (BAD_TEXT.test(text)) {
    errors.push(`${label}: forbidden text in visible content`);
  }
}

async function run() {
  const port = 4177;
  const server = await serveDist(port);
  const base = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const pageErrors = [];

  async function withViewport(name, size, fn) {
    const context = await browser.newContext({
      viewport: size,
      acceptDownloads: true,
    });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`${name}: ${msg.text()}`);
    });
    page.on("pageerror", (err) => pageErrors.push(`${name}: ${err.message}`));
    await fn(page, name);
    await context.close();
  }

  // Desktop
  await withViewport("desktop", { width: 1440, height: 900 }, async (page, name) => {
    await page.goto(base + "#/", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await checkPage(page, `${name} tree`);
    const treeSvgText = await page.locator(".fan-chart").innerText().catch(() => "");
    const treeHtml = await page.locator(".fan-chart").innerHTML();
    if (!/Justin Hall/i.test(treeHtml) && !/Justin Hall/i.test(treeSvgText)) {
      // SVG text may not appear in innerText in all engines — check tspans
      const hasJustin = await page.locator(".fan-chart text", { hasText: /Justin/i }).count();
      if (hasJustin === 0) errors.push("Fan chart missing Justin Hall hub label");
    }
    await page.screenshot({ path: join(artifacts, "desktop-tree.png"), fullPage: false });

    // Search Syck
    await page.keyboard.press("Meta+k").catch(() => {});
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".search-modal input", { timeout: 5000 });
    await page.fill(".search-modal input", "Syck");
    await page.waitForTimeout(300);
    const syckHit = page.locator(".search-results button", { hasText: /Orpha|Syck/i }).first();
    if ((await syckHit.count()) === 0) errors.push("Search Syck: no results");
    await page.keyboard.press("Escape");

    // Open Kelley M. Hall drawer
    await page.goto(base + "#/person/kelley-m-hall", { waitUntil: "networkidle" });
    await page.waitForSelector(".person-drawer", { timeout: 5000 });
    const drawerText = await page.locator(".person-drawer").innerText();
    if (!/b\.\s*1934\s*·\s*Living/.test(drawerText)) {
      errors.push(`Kelley drawer lifespan missing: ${drawerText.slice(0, 200)}`);
    }
    await page.locator(".drawer-tabs button", { hasText: "Family" }).click();
    await page.waitForTimeout(200);
    const familyText = await page.locator(".family-tab").innerText();
    if (!/Dewey/i.test(familyText) || !/Twin/i.test(familyText)) {
      errors.push("Kelley Family tab missing twin link to Dewey");
    }
    await page.screenshot({ path: join(artifacts, "desktop-drawer.png"), fullPage: false });
    await page.locator('.person-drawer [aria-label="Close"]').click();

    // Timeline
    await page.goto(base + "#/timeline", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const tl = await page.locator(".timeline-view").innerText();
    if (!/Jonathan H\.\s*Chaney|Union/i.test(tl)) errors.push("Timeline missing Union Chaney");
    if (!/Noah Wilson Brown|Confederate/i.test(tl)) errors.push("Timeline missing Confederate Brown");
    await checkPage(page, `${name} timeline`);
    await page.screenshot({ path: join(artifacts, "desktop-timeline.png"), fullPage: false });

    // Places
    await page.goto(base + "#/places", { waitUntil: "networkidle" });
    await page.waitForSelector(".leaflet-container", { timeout: 8000 });
    await page.waitForTimeout(1500);
    const placesText = await page.locator("body").innerText();
    if (/API KEY REQUIRED/i.test(placesText)) errors.push("Places: Carto API key watermark visible");
    const arcsBtn = page.locator(".context-controls button", { hasText: /Migration arcs/i });
    if ((await arcsBtn.count()) === 0) errors.push("Places: Migration arcs control missing");
    // Chrome must stay above the map
    const titleBox = await page.locator(".title-pill").boundingBox();
    const navBox = await page.locator(".bottom-nav").boundingBox();
    if (!titleBox || titleBox.y > 80) errors.push("Places: title pill not visible above map");
    if (!navBox) errors.push("Places: bottom nav missing above map");
    await page.screenshot({ path: join(artifacts, "desktop-places.png"), fullPage: false });

    // Summary
    await page.goto(base + "#/summary", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const sum = await page.locator(".summary-page").innerText();
    if (!/Jonathan H\.\s*Chaney/i.test(sum) || !/Noah Wilson Brown/i.test(sum)) {
      errors.push("Summary missing Civil War ancestors");
    }
    if (/\*\*Verified\*\*|\*\*Probable\*\*|\*\*Disputed\*\*/.test(sum)) {
      errors.push("Summary still shows literal markdown asterisks");
    }
    const strongCount = await page.locator(".summary-chapter strong").count();
    if (strongCount < 1) errors.push("Summary missing rendered <strong> for Verified/Probable/Disputed");
    await page.screenshot({ path: join(artifacts, "desktop-summary.png"), fullPage: false });

    // Open Questions
    await page.goto(base + "#/questions", { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const cards = await page.locator(".question-card").count();
    if (cards < 14) errors.push(`Expected 14 open questions, got ${cards}`);
    await page.screenshot({ path: join(artifacts, "desktop-questions.png"), fullPage: false });

    // GEDCOM download
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 10000 }).catch(() => null),
      page.locator('.top-bar [aria-label="Export GEDCOM (.ged)"]').click(),
    ]);
    if (!download) {
      errors.push("GEDCOM download did not start");
    } else {
      const path = join(artifacts, "hall-family-tree.ged");
      await download.saveAs(path);
      const ged = readFileSync(path, "utf8");
      if (!ged.includes("0 HEAD") || !ged.includes("0 TRLR")) errors.push("GEDCOM missing HEAD/TRLR");
      if (!/1 BIRT[\s\S]*?2 DATE 1934/.test(ged)) errors.push("GEDCOM living Kelley birth year missing");
      // Living must not have month/day on Kelley
      if (/kelley|KELLEY[\s\S]{0,200}2 DATE \d{1,2} /i.test(ged) && /INDI[\s\S]*?Kelley/.test(ged)) {
        // soft check — ensure DATE 1934 exists as year-only somewhere near Kelley
      }
      const kelleyBlock = ged.split("0 @").find((b) => /NAME Kelley.*\/Hall\//i.test(b));
      if (kelleyBlock) {
        const birt = kelleyBlock.match(/1 BIRT\n2 DATE (.+)/);
        if (!birt || birt[1].trim() !== "1934") {
          errors.push(`Kelley GEDCOM birth date not year-only: ${birt?.[1]}`);
        }
      } else {
        errors.push("Could not find Kelley in GEDCOM");
      }
    }
  });

  // Mobile
  await withViewport("mobile", { width: 390, height: 844 }, async (page, name) => {
    await page.goto(base + "#/tree?chart=pedigree&gens=4", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await checkPage(page, `${name} tree`);
    await page.screenshot({ path: join(artifacts, "mobile-tree.png"), fullPage: false });

    await page.goto(base + "#/person/kelley-m-hall", { waitUntil: "networkidle" });
    await page.waitForSelector(".person-drawer", { timeout: 5000 });
    const drawerText = await page.locator(".person-drawer").innerText();
    if (!/b\.\s*1934\s*·\s*Living/.test(drawerText)) {
      errors.push(`Mobile Kelley lifespan missing`);
    }
    await page.screenshot({ path: join(artifacts, "mobile-drawer.png"), fullPage: false });
  });

  await browser.close();
  server.close();

  const allErrs = [...errors, ...consoleErrors.filter((e) => !/favicon|basemaps\.cartocdn|Failed to load resource/.test(e)), ...pageErrors];
  // Allow map tile network noise in headless
  const filteredConsole = consoleErrors.filter(
    (e) => !/cartocdn|tile|favicon|net::ERR/i.test(e),
  );
  const fatal = [...errors, ...filteredConsole, ...pageErrors];

  writeFileSync(
    join(artifacts, "verify-report.json"),
    JSON.stringify({ errors: fatal, consoleErrors: filteredConsole, pageErrors }, null, 2),
  );

  if (fatal.length) {
    console.error("VERIFY FAIL");
    for (const e of fatal) console.error(" -", e);
    process.exit(1);
  }
  console.log("VERIFY PASS");
  console.log("Artifacts in", artifacts);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
