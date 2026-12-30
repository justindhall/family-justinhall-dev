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
if (!existsSync(join(dist, "docs", "documents-meta.json"))) {
  console.error("dist/docs missing — run npm run build:pages first (npm run build stays media-free)");
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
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

const NAV_LABELS = ["Tree", "Timeline", "Places", "Documents", "Stories"];
const QUESTION_UI = /Open Questions?|\bQuestions\b|Still a question|View question|questions that remain/;
const QUESTION_DOM = 'a[href*="questions"], .questions-view, .question-card, .question-row, .callout.question';

async function checkNav(page, label, selector) {
  const labels = (await page.locator(`${selector} button`).allInnerTexts()).map((t) => t.trim());
  if (labels.join("|") !== NAV_LABELS.join("|")) {
    errors.push(`${label}: nav is [${labels.join(", ")}], expected [${NAV_LABELS.join(", ")}]`);
  }
}

async function checkNoQuestionUi(page, label, scope = "body") {
  const text = await page.locator(scope).innerText();
  const hit = text.match(QUESTION_UI);
  if (hit) errors.push(`${label}: public question text "${hit[0]}"`);
  const nodes = await page.locator(`${scope} :is(${QUESTION_DOM})`).count();
  if (nodes) errors.push(`${label}: ${nodes} question link(s) or section(s) in the DOM`);
}

async function checkUnknownSlots(page, label, selector, expectUnknown) {
  const texts = (await page.locator(`${selector} text`).allTextContents()).map((t) => t.trim());
  if (texts.includes("?")) errors.push(`${label}: unknown parent slot shows "?" instead of "Unknown"`);
  if (expectUnknown && !texts.includes("Unknown")) errors.push(`${label}: no "Unknown" parent slots rendered`);
}

async function checkFanUnknownSlices(page, label) {
  const report = await page.evaluate(() => {
    const slices = [...document.querySelectorAll(".fan-chart .fan-slice")];
    const unknownCursors = new Set();
    const personCursors = new Set();
    const labels = [];
    let unknownSlices = 0;
    let missingTitle = 0;

    for (const g of slices) {
      const unknownPath = g.querySelector("path.unknown-slice");
      const cursor = getComputedStyle(g).cursor;
      if (unknownPath) {
        unknownSlices += 1;
        unknownCursors.add(cursor);
        const title = g.querySelector("title")?.textContent?.trim();
        if (title !== "Unknown") missingTitle += 1;
        const text = g.querySelector("text");
        if (text?.textContent?.trim() === "Unknown") {
          labels.push({ path: unknownPath, text, box: text.getBoundingClientRect() });
        }
      } else {
        personCursors.add(cursor);
      }
    }

    let overlapPairs = 0;
    let overflowingWedge = 0;
    const svg = document.querySelector(".fan-chart svg");
    const screenToUser = svg.getScreenCTM().inverse();
    for (let i = 0; i < labels.length; i++) {
      const a = labels[i].box;
      for (let j = i + 1; j < labels.length; j++) {
        const b = labels[j].box;
        if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) {
          overlapPairs += 1;
        }
      }
      const text = labels[i].text;
      const bb = text.getBBox();
      const textToScreen = text.getScreenCTM();
      const corners = [
        [bb.x, bb.y],
        [bb.x + bb.width, bb.y],
        [bb.x + bb.width, bb.y + bb.height],
        [bb.x, bb.y + bb.height],
      ];
      let outside = false;
      for (const [x, y] of corners) {
        const pt = svg.createSVGPoint();
        pt.x = x;
        pt.y = y;
        const user = pt.matrixTransform(textToScreen).matrixTransform(screenToUser);
        if (!labels[i].path.isPointInFill(user)) {
          outside = true;
          break;
        }
      }
      if (outside) overflowingWedge += 1;
    }

    return {
      unknownSlices,
      visibleUnknownLabels: labels.length,
      missingTitle,
      overlapPairs,
      overflowingWedge,
      unknownCursors: [...unknownCursors],
      personCursors: [...personCursors],
    };
  });

  if (report.unknownSlices === 0) errors.push(`${label}: no unknown fan slices rendered`);
  if (report.missingTitle) errors.push(`${label}: ${report.missingTitle} unknown slice(s) missing the Unknown title`);
  if (report.overflowingWedge) {
    errors.push(`${label}: ${report.overflowingWedge} "Unknown" fan label(s) spill outside their slice`);
  }
  if (report.overlapPairs) errors.push(`${label}: ${report.overlapPairs} overlapping "Unknown" fan label pair(s)`);
  if (report.unknownCursors.some((c) => c === "pointer")) {
    errors.push(`${label}: unknown fan slices still use cursor pointer (${report.unknownCursors.join(", ")})`);
  }
  if (report.personCursors.some((c) => c !== "pointer")) {
    errors.push(`${label}: person fan slices lost cursor pointer (${report.personCursors.join(", ")})`);
  }
}

async function checkFanPersonLabels(page, label) {
  const report = await page.evaluate(() => {
    const svg = document.querySelector(".fan-chart svg");
    if (!svg) return { missing: true, overflowing: [], overlaps: [] };
    const screenToUser = svg.getScreenCTM().inverse();
    const items = [];
    for (const g of document.querySelectorAll(".fan-chart .fan-slice[data-person-id]")) {
      const text = g.querySelector("text");
      const path = g.querySelector(":scope > path.fan-slice-fill");
      if (!text || !path) continue;
      const bb = text.getBBox();
      const textToScreen = text.getScreenCTM();
      const corners = [
        [bb.x, bb.y],
        [bb.x + bb.width, bb.y],
        [bb.x + bb.width, bb.y + bb.height],
        [bb.x, bb.y + bb.height],
      ].map(([x, y]) => {
        const pt = svg.createSVGPoint();
        pt.x = x;
        pt.y = y;
        return pt.matrixTransform(textToScreen).matrixTransform(screenToUser);
      });
      const bioLines = [...text.querySelectorAll(".fan-bio-place, .fan-bio-role")];
      const outside = bioLines.some((line) => {
        const lineBox = line.getBBox();
        if (lineBox.width <= 0 || lineBox.height <= 0) return false;
        const lineToScreen = line.getScreenCTM();
        for (let ix = 0; ix <= 8; ix++) {
          for (let iy = 0; iy <= 2; iy++) {
            const pt = svg.createSVGPoint();
            pt.x = lineBox.x + (lineBox.width * ix) / 8;
            pt.y = lineBox.y + (lineBox.height * iy) / 2;
            if (!path.isPointInFill(pt.matrixTransform(lineToScreen).matrixTransform(screenToUser))) return true;
          }
        }
        return false;
      });
      items.push({
        id: g.getAttribute("data-person-id"),
        text: text.textContent?.trim() ?? "",
        outside,
        corners,
      });
    }
    const overflowing = items.filter((item) => item.outside).map((item) => item.text || item.id);
    const overlaps = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i].corners;
        const b = items[j].corners;
        const separated = a.every((pt) => !pointInQuad(pt, b)) && b.every((pt) => !pointInQuad(pt, a));
        if (!separated) overlaps.push(`${items[i].text} / ${items[j].text}`);
      }
    }
    return { missing: false, overflowing, overlaps };

    function pointInQuad(pt, quad) {
      let inside = false;
      for (let i = 0, j = quad.length - 1; i < quad.length; j = i++) {
        const xi = quad[i].x;
        const yi = quad[i].y;
        const xj = quad[j].x;
        const yj = quad[j].y;
        const intersect = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 0.0) + xi;
        if (intersect) inside = !inside;
      }
      return inside;
    }
  });
  if (report.missing) errors.push(`${label}: fan chart missing while checking person labels`);
  if (report.overflowing.length) {
    errors.push(`${label}: ${report.overflowing.length} person label(s) spill outside their slice (${report.overflowing.slice(0, 6).join("; ")})`);
  }
  if (report.overlaps.length) {
    errors.push(`${label}: ${report.overlaps.length} overlapping person label pair(s) (${report.overlaps.slice(0, 4).join("; ")})`);
  }
  const clippedTransforms = await page.evaluate(() =>
    [...document.querySelectorAll(".fan-chart text")].filter(
      (text) => text.hasAttribute("transform") && (text.hasAttribute("clip-path") || text.hasAttribute("clipPath")),
    ).length,
  );
  if (clippedTransforms) {
    errors.push(`${label}: ${clippedTransforms} rotated fan label(s) still clip against their own transform`);
  }
}

async function focusOffset(page, personId) {
  return page.evaluate((id) => {
    const stage = document.querySelector(".tree-stage");
    const target = document.querySelector(`[data-person-id="${id}"]`);
    if (!stage || !target) return null;
    const stageBox = stage.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    return Math.hypot(
      stageBox.left + stageBox.width / 2 - (box.left + box.width / 2),
      stageBox.top + stageBox.height / 2 - (box.top + box.height / 2),
    );
  }, personId);
}

async function cardTexts(page, personId) {
  return page.evaluate((id) => {
    const g = document.querySelector(`.pedigree-chart [data-person-id="${id}"]`);
    if (!g) return null;
    return {
      texts: [...g.querySelectorAll("text")].map((t) => t.textContent?.trim() ?? ""),
      line3: g.querySelector(".pedigree-line-3")?.textContent?.trim() ?? null,
      aria: g.getAttribute("aria-label") ?? "",
      notch: Boolean(g.querySelector(".pedigree-disputed-notch")),
    };
  }, personId);
}

async function hoverPerson(page, selector, personId) {
  const box = await page.locator(`${selector}[data-person-id="${personId}"]`).boundingBox();
  if (!box) return null;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  const tip = page.locator(".fan-tooltip");
  if ((await tip.count()) === 0) return null;
  return {
    text: await tip.innerText(),
    box: await tip.boundingBox(),
  };
}

async function checkChartSelectAccess(page, label, previewOpen) {
  await page.waitForTimeout(previewOpen ? 220 : 40);
  const report = await page.evaluate(() => {
    const selects = [...document.querySelectorAll(".tree-view .context-controls select")];
    return selects.map((select) => {
      const pill = select.closest(".control-pill");
      const style = pill ? getComputedStyle(pill) : getComputedStyle(select);
      select.focus();
      return {
        label: select.getAttribute("aria-label") || "",
        visibility: style.visibility,
        opacity: style.opacity,
        inert: Boolean(pill instanceof HTMLElement && pill.inert),
        focused: document.activeElement === select,
      };
    });
  });
  if (!report.length) {
    errors.push(`${label}: chart selector controls missing`);
    return;
  }
  if (previewOpen) {
    if (report.some((item) => item.visibility !== "hidden")) {
      errors.push(`${label}: hidden chart selects visibility is ${report.map((item) => `${item.label}=${item.visibility}`).join(", ")}`);
    }
    if (report.some((item) => item.focused)) {
      errors.push(`${label}: hidden chart selects still received focus (${report.filter((item) => item.focused).map((item) => item.label).join(", ")})`);
    }
    const tabHits = [];
    await page.evaluate(() => {
      const active = document.activeElement;
      if (active instanceof HTMLElement) active.blur();
    });
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press("Tab");
      const hit = await page.evaluate(() => {
        const el = document.activeElement;
        if (!(el instanceof HTMLSelectElement)) return null;
        if (!el.closest(".tree-view .context-controls")) return null;
        return el.getAttribute("aria-label") || "select";
      });
      if (hit) tabHits.push(hit);
    }
    if (tabHits.length) {
      errors.push(`${label}: Tab reached hidden chart selects (${tabHits.join(", ")})`);
    }
  } else {
    if (report.some((item) => item.visibility === "hidden" || Number(item.opacity) < 0.95)) {
      errors.push(`${label}: chart selects stayed hidden after preview closed (${report.map((item) => `${item.label} vis=${item.visibility} op=${item.opacity}`).join(", ")})`);
    }
    if (report.some((item) => !item.focused || item.inert)) {
      errors.push(`${label}: chart selects were not focusable after preview closed`);
    }
  }
}

async function checkTooltipInViewport(page, label, tipBox) {
  const viewport = page.viewportSize();
  if (!tipBox || !viewport) {
    errors.push(`${label}: tooltip box missing`);
    return;
  }
  if (tipBox.x < 8 || tipBox.x + tipBox.width > viewport.width - 8 || tipBox.y < 8) {
    errors.push(`${label}: tooltip not clamped inside viewport (${JSON.stringify(tipBox)})`);
  }
}

async function checkChartBio(page, name, base) {
  await page.goto(base + "#/tree?chart=pedigree&gens=4", { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.mouse.move(8, 8);
  const pedigreeCards = {
    "mac-hatfield": { line3: /Campbell Co\., TN/, living: false },
    "earl-chaney": { line3: /Buchanan Co\., VA \+4/, living: false },
    "justin-derek-hall": { living: true },
    "colin-kelley-hall": { living: true },
    "sherry-lynn-chaney": { living: true },
    "kelley-m-hall": { living: true },
  };
  for (const [id, expect] of Object.entries(pedigreeCards)) {
    const card = await cardTexts(page, id);
    if (!card) {
      errors.push(`${name} pedigree missing card ${id}`);
      continue;
    }
    if (expect.living) {
      if (card.line3) errors.push(`${name} living card ${id} shows bio line ${card.line3}`);
      if (card.texts.length !== 2) errors.push(`${name} living card ${id} is not two lines`);
      if (!/Living/.test(card.texts[1] ?? "")) errors.push(`${name} living card ${id} missing Living years`);
    } else if (!card.line3 || !expect.line3.test(card.line3)) {
      errors.push(`${name} pedigree ${id} line 3 is ${card.line3}`);
    }
  }
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_bio_4gen.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=pedigree&gens=all", { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  for (const [id, pattern] of [
    ["jonathan-h-chaney", /Pike Co\., KY · Union/],
    ["noah-wilson-brown", /Stokes Co\., NC \+1 · CSA/],
    ["isom-skidmore-cordle", /^CSA$/],
    ["abel-r-chaney", /Virginia \+1/],
  ]) {
    const card = await cardTexts(page, id);
    if (!card) errors.push(`${name} pedigree missing deep card ${id}`);
    else if (!card.line3 || !pattern.test(card.line3)) errors.push(`${name} pedigree ${id} line 3 is ${card.line3}`);
    if (id === "abel-r-chaney" && card && !card.notch) errors.push(`${name} Abel card missing disputed notch`);
    if (id === "isom-skidmore-cordle" && card?.line3 && /Co\.,|Virginia|Kentucky/.test(card.line3)) {
      errors.push(`${name} Isom card shows a place line`);
    }
  }
  if ((await page.locator(".pedigree-unknown").count()) === 0) {
    errors.push(`${name} pedigree missing Unknown card`);
  }
  await page.goto(base + "#/tree?chart=pedigree&gens=all&focus=noah-wilson-brown", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.mouse.move(8, 8);
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_noah_abel.png"), fullPage: false });
  await page.goto(base + "#/tree?chart=pedigree&gens=all&focus=abel-r-chaney", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.mouse.move(8, 8);
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_abel_notch.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=pedigree&gens=all&focus=earl-chaney", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const earlTip = await hoverPerson(page, '.pedigree-chart [data-person-id]', "earl-chaney");
  if (!earlTip || !/Lived: Buchanan Co\., VA → Pike Co\., KY → Tazewell Co\., VA → Osceola Co\., FL → Levy Co\., FL/.test(earlTip.text) || !/Retired coal miner/.test(earlTip.text) || !/Verified/.test(earlTip.text)) {
    errors.push(`${name} Earl pedigree tooltip mismatch: ${earlTip?.text ?? "missing"}`);
  }
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_earl_tooltip.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=pedigree&gens=4", { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  const justinBox = await page.locator('.pedigree-chart [data-person-id="justin-derek-hall"]').boundingBox();
  if (!justinBox) errors.push(`${name} pedigree Justin card missing for edge tooltip`);
  else {
    await page.mouse.move(justinBox.x + 4, justinBox.y + 4);
    await page.waitForTimeout(200);
    await checkTooltipInViewport(page, `${name} pedigree left/top-edge tooltip`, await page.locator(".fan-tooltip").boundingBox());
    await page.screenshot({ path: join(artifacts, "desktop_pedigree_tooltip_edge.png"), fullPage: false });
  }
  await page.goto(base + "#/tree?chart=pedigree&gens=all&focus=earl-chaney", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const unknownBox = await page.locator(".pedigree-unknown").evaluateAll((nodes) => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    for (const node of nodes) {
      const box = node.getBoundingClientRect();
      if (box.width > 0 && box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height) {
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      }
    }
    return null;
  });
  if (!unknownBox) errors.push(`${name} pedigree has no visible Unknown card`);
  else {
    await page.mouse.move(unknownBox.x + unknownBox.width / 2, unknownBox.y + unknownBox.height / 2);
    await page.waitForTimeout(200);
    const unknownTip = await page.locator(".fan-tooltip").innerText().catch(() => "");
    if (unknownTip.trim() !== "Unknown") errors.push(`${name} pedigree unknown tooltip is ${JSON.stringify(unknownTip)}`);
  }

  await page.goto(base + "#/tree?chart=pedigree&gens=all&focus=isom-skidmore-cordle", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const isomTip = await hoverPerson(page, '.pedigree-chart [data-person-id]', "isom-skidmore-cordle");
  if (!isomTip || !/CSA · 16th VA Cav\./.test(isomTip.text) || /Lived:|Born |Died /.test(isomTip.text)) {
    errors.push(`${name} Isom pedigree tooltip mismatch: ${isomTip?.text ?? "missing"}`);
  }
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_isom_tooltip.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=pedigree&gens=all&focus=george-washington-mcpeek-sr", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const mcpeekTip = await hoverPerson(page, '.pedigree-chart [data-person-id]', "george-washington-mcpeek-sr");
  if (!mcpeekTip || !/Born Scott Co\., VA · Died Pike Co\., KY/.test(mcpeekTip.text)) {
    errors.push(`${name} McPeek pedigree tooltip mismatch: ${mcpeekTip?.text ?? "missing"}`);
  }
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_mcpeek_tooltip.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=pedigree&gens=4&focus=justin-derek-hall", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const justinTip = await hoverPerson(page, '.pedigree-chart [data-person-id]', "justin-derek-hall");
  if (!justinTip || !/b\. 1992 · Living/.test(justinTip.text) || /Lived:|Born |Died |Co\.,/.test(justinTip.text)) {
    errors.push(`${name} Justin pedigree tooltip mismatch: ${justinTip?.text ?? "missing"}`);
  }
  await page.goto(base + "#/tree?chart=pedigree&gens=4&focus=kelley-m-hall", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const kelleyTip = await hoverPerson(page, '.pedigree-chart [data-person-id]', "kelley-m-hall");
  if (!kelleyTip || !/b\. 1934 · Living/.test(kelleyTip.text) || /Lived:|Born |Died |Co\.,/.test(kelleyTip.text)) {
    errors.push(`${name} Kelley pedigree tooltip mismatch: ${kelleyTip?.text ?? "missing"}`);
  }
  await page.screenshot({ path: join(artifacts, "desktop_pedigree_living_tooltip.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=fan&gens=4", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  await page.mouse.move(8, 8);
  const fanMid = await page.evaluate(() => {
    const places = [...document.querySelectorAll(".fan-chart .fan-slice[data-person-id]")].flatMap((g) => {
      const place = g.querySelector(".fan-bio-place")?.textContent?.trim();
      return place ? [{ id: g.getAttribute("data-person-id"), place }] : [];
    });
    const roles = [...document.querySelectorAll(".fan-bio-role")].map((n) => n.textContent?.trim());
    const livingPlaces = ["justin-derek-hall", "colin-kelley-hall", "sherry-lynn-chaney", "kelley-m-hall"].filter((id) =>
      document.querySelector(`.fan-chart [data-person-id="${id}"] .fan-bio-place, .fan-chart [data-person-id="${id}"] .fan-bio-role`),
    );
    return { zoom: document.querySelector(".zoom-pct")?.textContent ?? "", places, roles, livingPlaces };
  });
  if (!/122%/.test(fanMid.zoom)) errors.push(`${name} fan default zoom is ${fanMid.zoom}, expected 122%`);
  if (fanMid.places.length < 3) errors.push(`${name} fan mid zoom missing gen 1–3 place lines`);
  const jeanMid = fanMid.places.find((p) => p.id === "jean-ann-hatfield")?.place ?? "";
  const bobbyMid = fanMid.places.find((p) => p.id === "bobby-allen-chaney")?.place ?? "";
  if (jeanMid !== "Campbell Co., TN +2") {
    errors.push(`${name} fan mid zoom Jean place is ${JSON.stringify(jeanMid)}`);
  }
  if (bobbyMid !== "Pike Co., KY +2") {
    errors.push(`${name} fan mid zoom Bobby place is ${JSON.stringify(bobbyMid)}`);
  }
  if (fanMid.roles.length) errors.push(`${name} fan mid zoom shows role lines`);
  if (fanMid.livingPlaces.length) errors.push(`${name} fan mid zoom shows bio on living people`);
  const gen4 = await page.evaluate(() => {
    const ids = ["james-epson-hall", "james-m-mullins", "laban-mallicoat", "jonathan-christopher-chaney"];
    return ids.filter((id) => document.querySelector(`.fan-chart [data-person-id="${id}"] .fan-bio-place, .fan-chart [data-person-id="${id}"] .fan-bio-role`));
  });
  if (gen4.length) errors.push(`${name} fan mid zoom shows bio on gen 4+: ${gen4.join(", ")}`);
  await checkFanPersonLabels(page, `${name} fan bio mid`);
  await page.screenshot({ path: join(artifacts, "desktop_fan_bio_mid.png"), fullPage: false });

  for (let i = 0; i < 8; i++) {
    const zoom = parseInt(await page.locator(".zoom-pct").innerText(), 10);
    if (zoom > 140) break;
    await page.locator('.context-controls button[aria-label="Zoom in"]').click();
    await page.waitForTimeout(80);
  }
  await page.waitForTimeout(500);
  await page.mouse.move(8, 8);
  const fanClose = await page.evaluate(() => ({
    zoom: document.querySelector(".zoom-pct")?.textContent ?? "",
    roles: [...document.querySelectorAll(".fan-chart .fan-slice[data-person-id]")].flatMap((g) => {
      const role = g.querySelector(".fan-bio-role")?.textContent?.trim();
      return role ? [{ id: g.getAttribute("data-person-id"), role }] : [];
    }),
  }));
  if (parseInt(fanClose.zoom, 10) <= 140) errors.push(`${name} fan close zoom is ${fanClose.zoom}`);
  if (!fanClose.roles.some((r) => r.id === "ruth-ann-sparks" && r.role === "Homemaker")) {
    errors.push(`${name} fan close zoom missing Ruth Homemaker role line`);
  }
  const closePlaces = await page.evaluate(() => ({
    jean: document.querySelector('.fan-chart [data-person-id="jean-ann-hatfield"] .fan-bio-place')?.textContent?.trim() ?? "",
    bobby: document.querySelector('.fan-chart [data-person-id="bobby-allen-chaney"] .fan-bio-place')?.textContent?.trim() ?? "",
    living: ["justin-derek-hall", "colin-kelley-hall", "sherry-lynn-chaney", "kelley-m-hall"].filter((id) =>
      document.querySelector(`.fan-chart [data-person-id="${id}"] .fan-bio-place, .fan-chart [data-person-id="${id}"] .fan-bio-role`),
    ),
  }));
  if (closePlaces.jean !== "Campbell Co., TN +2") {
    errors.push(`${name} fan close zoom Jean place is ${JSON.stringify(closePlaces.jean)}`);
  }
  if (closePlaces.bobby !== "Pike Co., KY +2") {
    errors.push(`${name} fan close zoom Bobby place is ${JSON.stringify(closePlaces.bobby)}`);
  }
  if (closePlaces.living.length) errors.push(`${name} fan close zoom shows bio on living people`);
  await checkFanPersonLabels(page, `${name} fan bio close`);
  await page.screenshot({ path: join(artifacts, "desktop_fan_bio_close.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=fan&gens=4&focus=earl-chaney", { waitUntil: "networkidle" });
  await page.waitForTimeout(400);
  await page.locator('.context-controls button[aria-label="Fit"]').click();
  await page.waitForTimeout(700);
  const fanEarl = await hoverPerson(page, '.fan-chart .fan-slice[data-person-id]', "earl-chaney");
  if (!fanEarl || !/Lived: Buchanan Co\., VA → Pike Co\., KY → Tazewell Co\., VA → Osceola Co\., FL → Levy Co\., FL/.test(fanEarl.text)) {
    errors.push(`${name} Earl fan tooltip mismatch: ${fanEarl?.text ?? "missing"}`);
  }
  await page.screenshot({ path: join(artifacts, "desktop_fan_earl_tooltip.png"), fullPage: false });

  await page.goto(base + "#/tree?chart=fan&gens=all&focus=jonathan-h-chaney", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);
  const fanJonathan = await hoverPerson(page, '.fan-chart .fan-slice[data-person-id]', "jonathan-h-chaney");
  if (!fanJonathan || !/Union · Private, 39th KY Inf\./.test(fanJonathan.text) || !/Pike Co\., KY/.test(fanJonathan.text)) {
    errors.push(`${name} Jonathan fan tooltip mismatch: ${fanJonathan?.text ?? "missing"}`);
  }
  await page.screenshot({ path: join(artifacts, "desktop_fan_jonathan_tooltip.png"), fullPage: false });
  const hub = await page.locator('.fan-chart .fan-slice[data-person-id="justin-derek-hall"]').boundingBox();
  if (hub) {
    await page.mouse.move(hub.x + hub.width / 2, Math.max(10, hub.y + 6));
    await page.waitForTimeout(200);
    await checkTooltipInViewport(page, `${name} fan edge tooltip`, await page.locator(".fan-tooltip").boundingBox());
    await page.screenshot({ path: join(artifacts, "desktop_fan_tooltip_edge.png"), fullPage: false });
  }
}

async function checkRemovedRoute(page, label, base, hash, fresh) {
  if (fresh) {
    await page.goto("about:blank");
    await page.goto(base + hash, { waitUntil: "networkidle" });
  } else {
    await page.evaluate((h) => {
      window.location.hash = h;
    }, hash);
  }
  await page.waitForTimeout(500);
  const how = fresh ? "load" : "hashchange";
  if ((await page.locator(".tree-view :is(.fan-chart, .pedigree-chart)").count()) === 0) {
    errors.push(`${label} ${hash} (${how}): tree did not render`);
  }
  if ((await page.locator("h1", { hasText: /Open Questions/i }).count()) > 0) {
    errors.push(`${label} ${hash} (${how}): Open Questions heading rendered`);
  }
  const current = await page.evaluate(() => window.location.hash);
    if (current !== "#/" && !current.startsWith("#/tree")) {
      errors.push(`${label} ${hash} (${how}): address bar left at ${current}, expected #/`);
    }
  await checkNoQuestionUi(page, `${label} ${hash} (${how})`);
}

async function checkDrawerHasNoQuestions(page, label, base, personId) {
  await page.goto(`${base}#/person/${personId}`, { waitUntil: "networkidle" });
  await page.waitForSelector(".person-drawer", { timeout: 5000 });
  for (const tab of ["Story", "Family", "Sources", "Notes"]) {
    await page.locator(".drawer-tabs button", { hasText: tab }).click();
    await page.waitForTimeout(150);
    await checkNoQuestionUi(page, `${label} drawer ${personId} ${tab}`, ".person-drawer");
    const text = await page.locator(".person-drawer").innerText();
    if (tab === "Story" && !/Records disagree/.test(text)) {
      errors.push(`${label} drawer ${personId}: disputed "Records disagree" callout missing`);
    }
    if (tab === "Family" && !/Unknown/.test(await page.locator(".family-tab").innerText())) {
      errors.push(`${label} drawer ${personId}: unknown parent row missing`);
    }
  }
  await page.locator('.person-drawer [aria-label="Close"]').click();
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
    await checkNav(page, `${name} nav`, ".bottom-nav");
    await checkUnknownSlots(page, `${name} fan`, ".fan-chart", false);
    await checkFanUnknownSlices(page, `${name} fan`);
    await checkFanPersonLabels(page, `${name} fan`);
    await checkNoQuestionUi(page, `${name} tree`);
    await page.screenshot({ path: join(artifacts, "desktop-tree.png"), fullPage: false });
    await page.screenshot({ path: join(artifacts, "desktop_tree_fan_all.png"), fullPage: false });
    const panBefore = await page.locator(".fan-chart").evaluate((el) => el.style.transform);
    await page.mouse.move(720, 460);
    await page.mouse.down();
    await page.mouse.move(790, 520, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const panAfter = await page.locator(".fan-chart").evaluate((el) => el.style.transform);
    if (panBefore === panAfter) errors.push("Desktop Fan drag did not pan the chart");
    const zoomBefore = await page.locator(".zoom-pct").innerText();
    await page.locator('.context-controls button[aria-label="Zoom in"]').click();
    await page.waitForTimeout(150);
    const zoomAfter = await page.locator(".zoom-pct").innerText();
    if (zoomBefore === zoomAfter) errors.push("Desktop Fan zoom in did not change the zoom");
    await page.locator('.context-controls button[aria-label="Fit"]').click();
    await page.waitForTimeout(150);

    const fanPerson = page.locator('.fan-chart .fan-slice[data-person-id]').nth(1);
    const fanBox = await fanPerson.boundingBox();
    if (!fanBox) errors.push("Desktop Fan person slice has no box");
    else await page.mouse.click(fanBox.x + fanBox.width / 2, fanBox.y + fanBox.height / 2);
    await page.waitForSelector(".person-drawer", { timeout: 5000 }).catch(() => {
      errors.push("Desktop Fan mouse click did not open a drawer");
    });
    if (await page.locator(".person-drawer").count()) {
      await page.locator('.person-drawer [aria-label="Close"]').click();
    }

    await page.goto(base + "#/tree?chart=fan&gens=all&focus=noah-wilson-brown", { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    const focusOpen = await focusOffset(page, "noah-wilson-brown");
    if (focusOpen == null || focusOpen > 36) {
      errors.push(`Desktop fan focus did not center the person (offset ${focusOpen ?? "missing"})`);
    }
    await page.locator('.context-controls button[aria-label="Fit"]').click();
    await page.waitForTimeout(700);
    const focusFit = await focusOffset(page, "noah-wilson-brown");
    if (focusFit == null || focusFit > 36) {
      errors.push(`Desktop fan Fit left the focused person off center (offset ${focusFit ?? "missing"})`);
    }

    await page.goto(base + "#/tree?chart=pedigree&gens=4", { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(artifacts, "desktop_tree_pedigree_4gen.png"), fullPage: false });
    await checkChartBio(page, name, base);
    await page.goto(base + "#/tree?chart=pedigree&gens=4", { waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    const pedPerson = page.locator('.pedigree-chart [data-person-id]').first();
    const pedBox = await pedPerson.boundingBox();
    if (!pedBox) errors.push("Desktop Pedigree person card has no box");
    else await page.mouse.click(pedBox.x + pedBox.width / 2, pedBox.y + pedBox.height / 2);
    await page.waitForSelector(".person-drawer", { timeout: 5000 }).catch(() => {
      errors.push("Desktop Pedigree mouse click did not open a drawer");
    });
    if (await page.locator(".person-drawer").count()) {
      await page.locator('.person-drawer [aria-label="Close"]').click();
    }

    // Search Syck
    await page.keyboard.press("Meta+k").catch(() => {});
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".search-modal input", { timeout: 5000 });
    await page.fill(".search-modal input", "Syck");
    await page.waitForTimeout(300);
    const syckHit = page.locator(".search-results button", { hasText: /Orpha|Syck/i }).first();
    if ((await syckHit.count()) === 0) errors.push("Search Syck: no results");
    await checkNoQuestionUi(page, `${name} search Syck`, ".search-modal");
    await page.fill(".search-modal input", "Chaney");
    await page.waitForTimeout(300);
    await checkNoQuestionUi(page, `${name} search Chaney`, ".search-modal");
    await page.fill(".search-modal input", "Bobby Chaney");
    await page.waitForTimeout(300);
    const bobbyHit = page.locator(".search-results button", { hasText: /Bobby/i }).first();
    if ((await bobbyHit.count()) === 0) errors.push('Search "Bobby Chaney": no results');
    const closeLabel = await page.locator(".search-header button").innerText();
    if (!/Close/.test(closeLabel)) errors.push(`Search close button label is "${closeLabel}", expected × Close`);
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

    await checkDrawerHasNoQuestions(page, name, base, "abel-r-chaney");

    // Timeline
    await page.goto(base + "#/timeline", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const tl = await page.locator(".timeline-view").innerText();
    if (!/Jonathan H\.\s*Chaney|Union/i.test(tl)) errors.push("Timeline missing Union Chaney");
    if (!/Noah Wilson Brown|Confederate/i.test(tl)) errors.push("Timeline missing Confederate Brown");
    const allEvents = page.getByRole("button", { name: "All Events" });
    if (await allEvents.count()) await allEvents.click();
    await page.waitForSelector(".timeline-doc-thumbs img", { timeout: 8000 }).catch(() => {
      errors.push("Timeline document thumbnails missing");
    });
    const timelineThumbs = await page.locator(".timeline-doc-thumbs img").evaluateAll((imgs) =>
      imgs.map((img) => (img instanceof HTMLImageElement ? img.getAttribute("src") || "" : "")),
    );
    if (!timelineThumbs.some((src) => src.includes("lva-197-1817-015/p02"))) {
      errors.push("Timeline 1817 chancery thumb did not use thumbPage 2: " + timelineThumbs.join(", "));
    }
    await checkPage(page, `${name} timeline`);
    await checkNoQuestionUi(page, `${name} timeline`);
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
    await checkNoQuestionUi(page, `${name} places`);
    await page.screenshot({ path: join(artifacts, "desktop-places.png"), fullPage: false });
    await page.screenshot({ path: join(artifacts, "desktop_places_default.png"), fullPage: false });
    const placesZoom = await page.evaluate(() => {
      const map = document.querySelector(".leaflet-container");
      return map ? Number(map.getAttribute("data-zoom") || 0) : 0;
    });
    const zoomNow = await page.evaluate(() => {
      const el = document.querySelector(".leaflet-container");
      // Leaflet stores zoom on the map instance via the pane transform; read visible US framing from center.
      return window.__placesZoom ?? null;
    });
    void placesZoom;
    void zoomNow;
    const mapState = await page.evaluate(() => {
      const leaflet = document.querySelector(".leaflet-container");
      if (!leaflet) return null;
      const anyMap = leaflet;
      return {
        hasFitAll: Boolean([...document.querySelectorAll(".context-controls button")].some((b) => /Fit all/i.test(b.textContent || ""))),
        chips: [...document.querySelectorAll(".lineage-chips button")].map((b) => b.textContent?.trim()),
      };
    });
    if (!mapState?.hasFitAll) errors.push("Places: Fit all button missing");
    if (!mapState?.chips?.length) errors.push("Places: lineage chips missing on desktop");
    const usFrame = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll(".leaflet-tile")];
      return tiles.length;
    });
    if (usFrame < 1) errors.push("Places: map tiles did not load");
    const center = await page.evaluate(() => {
      const mapEl = document.querySelector(".leaflet-container");
      return mapEl ? mapEl.getBoundingClientRect() : null;
    });
    if (!center) errors.push("Places: map container missing");
    const zoomLevel = await page.locator(".leaflet-container").evaluate((el) => {
      const match = [...el.querySelectorAll(".leaflet-tile")].map((t) => t.getAttribute("src") || "").find(Boolean);
      const z = match?.match(/\/(\d+)\/\d+\/\d+\.png/);
      return z ? Number(z[1]) : 0;
    });
    if (zoomLevel < 5) errors.push(`Places: default zoom ${zoomLevel} is too far out for US family places`);
    const usTiles = await page.evaluate(() => {
      const srcs = [...document.querySelectorAll(".leaflet-tile")]
        .map((t) => t.getAttribute("src") || "")
        .filter(Boolean);
      const parsed = srcs
        .map((src) => {
          const m = src.match(/\/(\d+)\/(\d+)\/(\d+)\.png/);
          return m ? { z: Number(m[1]), x: Number(m[2]), y: Number(m[3]) } : null;
        })
        .filter(Boolean);
      if (!parsed.length) return { ok: false, reason: "no tiles" };
      const z = parsed[0].z;
      const xs = parsed.map((t) => t.x).sort((a, b) => a - b);
      const midX = xs[Math.floor(xs.length / 2)];
      const world = 2 ** z;
      const lng = (midX / world) * 360 - 180;
      return { ok: lng < -60 && lng > -130, lng, z, midX };
    });
    if (!usTiles.ok) {
      errors.push(`Places: default frame is not over the US (lng ${usTiles.lng ?? "n/a"}, zoom ${usTiles.z ?? "n/a"})`);
    }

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
    await checkNoQuestionUi(page, `${name} summary`);
    const lastChapterGedcom = page.locator(".summary-chapter").last().locator(".gedcom-link button", {
      hasText: /Download the family tree/,
    });
    if ((await lastChapterGedcom.count()) !== 1) errors.push("Summary: GEDCOM download missing from last chapter");
    await page.screenshot({ path: join(artifacts, "desktop-summary.png"), fullPage: false });
    const storiesHeading = await page.locator(".summary-screen-header h1").innerText();
    if (!/Family Stories/.test(storiesHeading)) errors.push(`Stories heading is "${storiesHeading}"`);
    await page.goto(base + "#/summary/hall-hatfield", { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(artifacts, "desktop_summary_chapter2.png"), fullPage: false });

    await page.goto(base + "#/person/noah-wilson-brown", { waitUntil: "networkidle" });
    await page.waitForSelector(".person-drawer", { timeout: 5000 });
    await page.screenshot({ path: join(artifacts, "desktop_drawer_noah_military.png"), fullPage: false });
    const badgeOverflow = await page.evaluate(() => {
      const badges = [...document.querySelectorAll(".person-drawer .badge")];
      return badges.some((b) => b.scrollHeight > b.clientHeight + 1);
    });
    if (badgeOverflow) errors.push("Military badge text overflows the badge box");
    await page.locator('.person-drawer [aria-label="Close"]').click();

    // Documents archive navigation
    await page.goto(base + "#/", { waitUntil: "networkidle" });
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".search-modal input", { timeout: 5000 });
    await page.fill(".search-modal input", "Hellier");
    await page.waitForSelector(".search-results button", { timeout: 8000 });
    await page.locator(".search-results button", { hasText: /Hellier v\. Syck/ }).first().click();
    await page.waitForSelector(".document-reader", { timeout: 8000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".document-reader", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Escape from search-opened reader did not close the reader");
    });
    const afterSearchEsc = await page.evaluate(() => location.hash);
    if (/documents\//.test(afterSearchEsc)) errors.push("Escape from search-opened reader stayed on the document: " + afterSearchEsc);
    if (await page.locator(".document-reader").count()) errors.push("Escape from search-opened reader left the reader open");

    await page.goto(base + "#/person/james-epson-hall", { waitUntil: "networkidle" });
    await page.waitForSelector(".person-drawer", { timeout: 8000 });
    await page.waitForSelector(".person-documents .doc-tile", { timeout: 8000 });
    await page.locator(".person-documents .doc-tile").first().click();
    await page.waitForSelector(".document-reader", { timeout: 8000 });
    await page.keyboard.press("Escape");
    await page.waitForSelector(".person-drawer", { timeout: 5000 }).catch(() => {
      errors.push("Escape from drawer-opened reader did not restore the person drawer");
    });
    const afterDrawerEsc = await page.evaluate(() => location.hash);
    if (!/person\/james-epson-hall/.test(afterDrawerEsc)) {
      errors.push("Escape from drawer-opened reader did not restore the person route: " + afterDrawerEsc);
    }

    await page.goto(base + "#/person/james-epson-hall/sources", { waitUntil: "networkidle" });
    await page.waitForSelector(".source-card", { timeout: 8000 });
    const inspect1882 = page
      .locator(".source-card", { hasText: /birth register \(1882\)|John H\. Hall, born May 15, 1882/i })
      .getByRole("button", { name: /Inspect document/ })
      .first();
    if ((await inspect1882.count()) === 0) errors.push("James Epson Hall Sources tab missing Inspect document for the 1882 birth register");
    else {
      await inspect1882.click();
      await page.waitForSelector(".document-reader", { timeout: 8000 });
      const placeChip = page.locator(".reader-connected div", { has: page.locator("h3", { hasText: "Places" }) }).locator(".person-chip", { hasText: /Buchanan County/ }).first();
      if ((await placeChip.count()) === 0) errors.push("1882 reader missing Buchanan County place chip");
      else {
        await placeChip.click();
        await page.waitForTimeout(300);
        const placeHash = await page.evaluate(() => location.hash);
        if (placeHash !== "#/places/buchanan-county-va") {
          errors.push("Reader place link from the person drawer did not open #/places/buchanan-county-va: " + placeHash);
        }
        if (await page.locator(".person-drawer").count()) errors.push("Reader place link left the person drawer open");
        if (await page.locator(".document-reader").count()) errors.push("Reader place link left the reader open");
      }
    }
    if (await page.locator(".places-view, .leaflet-container").count()) {
      const placeDocs = page.locator(".place-documents");
      if ((await placeDocs.count()) === 0) errors.push("Places drawer missing Documents from here");
      else {
        const placeDocsStyle = await placeDocs.evaluate((el) => {
          const list = el.querySelector("ul");
          const heading = el.querySelector("h3");
          return {
            pad: getComputedStyle(el).paddingLeft,
            bullets: list ? getComputedStyle(list).listStyleType : "missing",
            headingLeft: heading ? heading.getBoundingClientRect().left - el.getBoundingClientRect().left : -1,
          };
        });
        if (placeDocsStyle.pad === "0px") errors.push("Places Documents from here has no horizontal padding");
        if (placeDocsStyle.bullets !== "none") errors.push("Places Documents from here still shows list bullets");
      }
    } else {
      errors.push("Reader place link did not open the Places view");
    }

    await page.goto(base + "#/documents/fs-birth-1882-john-h-hall", { waitUntil: "networkidle" });
    await page.waitForSelector(".document-reader", { timeout: 8000 });
    const readerTabEscape = [];
    for (let i = 0; i < 24; i++) {
      await page.keyboard.press("Tab");
      const inReader = await page.evaluate(() => Boolean(document.activeElement?.closest(".document-reader")));
      if (!inReader) readerTabEscape.push(i);
    }
    if (readerTabEscape.length) errors.push("Tab left the desktop document reader");
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".search-modal input", { timeout: 5000 });
    await page.waitForFunction(() => Boolean(document.activeElement?.closest(".search-modal")));
    const readerSearchTabEscape = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      const inSearch = await page.evaluate(() => Boolean(document.activeElement?.closest(".search-modal")));
      if (!inSearch) readerSearchTabEscape.push(i);
    }
    if (readerSearchTabEscape.length) errors.push("Tab left search while the document reader was open");
    const scanTransformBefore = await page.locator(".document-reader img").first().evaluate((el) => getComputedStyle(el).transform).catch(() => "");
    await page.locator(".search-modal input").fill("");
    await page.keyboard.type("r");
    const searchQuery = await page.locator(".search-modal input").inputValue();
    const scanTransformAfter = await page.locator(".document-reader img").first().evaluate((el) => getComputedStyle(el).transform).catch(() => "");
    if (searchQuery !== "r") errors.push(`Reader search query became "${searchQuery}"`);
    if (scanTransformBefore && scanTransformAfter && scanTransformBefore !== scanTransformAfter) {
      errors.push("Typing in search rotated the document reader");
    }
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-modal", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Escape did not close search above the document reader");
    });
    if (!(await page.locator(".document-reader").count())) errors.push("Escape from search closed the document reader");
    const directPlaceChip = page.locator(".reader-connected div", { has: page.locator("h3", { hasText: "Places" }) }).locator(".person-chip").first();
    if ((await directPlaceChip.count()) === 0) errors.push("1882 reader missing place chip");
    else {
      await directPlaceChip.click();
      await page.waitForTimeout(300);
      const placeHash = await page.evaluate(() => location.hash);
      if (/documents\//.test(placeHash) || !/#\/places\//.test(placeHash)) {
        errors.push("Reader place link did not navigate to the place route: " + placeHash);
      }
      if (await page.locator(".document-reader").count()) errors.push("Reader place link left the reader open");
      const placeDocs = page.locator(".place-documents");
      if ((await placeDocs.count()) === 0) errors.push("Places drawer missing Documents from here");
      else {
        const placeDocsStyle = await placeDocs.evaluate((el) => {
          const list = el.querySelector("ul");
          const heading = el.querySelector("h3");
          return {
            pad: getComputedStyle(el).paddingLeft,
            bullets: list ? getComputedStyle(list).listStyleType : "missing",
            headingLeft: heading ? heading.getBoundingClientRect().left - el.getBoundingClientRect().left : -1,
          };
        });
        if (placeDocsStyle.pad === "0px") errors.push("Places Documents from here has no horizontal padding");
        if (placeDocsStyle.bullets !== "none") errors.push("Places Documents from here still shows list bullets");
      }
    }

    await page.goto(base + "#/person/james-epson-hall/sources", { waitUntil: "networkidle" });
    await page.waitForSelector(".source-card-meta", { timeout: 8000 });
    const marriageMeta = page.locator(".source-card", { hasText: /MARRIAGE RECORD|marriage record/i }).locator(".source-card-meta").first();
    if ((await marriageMeta.count()) === 0) errors.push("Drawer missing marriage record meta");
    else {
      const metaBox = await marriageMeta.evaluate((el) => {
        const card = el.closest(".source-card");
        const date = el.querySelector(".source-card-date");
        const cardBox = card?.getBoundingClientRect();
        const metaRect = el.getBoundingClientRect();
        return {
          overflow: cardBox ? metaRect.right - cardBox.right : 99,
          dateNowrap: date ? getComputedStyle(date).whiteSpace : "missing",
          wrap: getComputedStyle(el).flexWrap,
        };
      });
      if (metaBox.overflow > 1) errors.push(`Marriage record meta overflows the card by ${metaBox.overflow}px`);
      if (metaBox.dateNowrap !== "nowrap") errors.push(`Marriage record date white-space is ${metaBox.dateNowrap}`);
      if (metaBox.wrap !== "wrap") errors.push(`Marriage record meta flex-wrap is ${metaBox.wrap}`);
    }

    await page.goto(base + "#/person/james-epson-hall", { waitUntil: "networkidle" });
    await page.waitForSelector(".person-documents", { timeout: 8000 });
    const seeAll = page.locator(".person-documents .doc-tile.is-more, .person-documents button", { hasText: /See all/ });
    if ((await seeAll.count()) === 0) errors.push("Person drawer missing See all documents");
    else {
      await seeAll.first().click();
      await page.waitForSelector(".documents-view", { timeout: 8000 });
      if (await page.locator(".person-drawer").count()) errors.push("See all documents left the person drawer open");
      const seeAllHash = await page.evaluate(() => location.hash);
      if (!/#\/documents/.test(seeAllHash) || /person=/.test(seeAllHash) === false) {
        errors.push("See all documents did not open the filtered archive: " + seeAllHash);
      }
      await page.waitForSelector(".doc-card", { timeout: 8000 });
      const seeAllText = await page.locator(".documents-view").innerText();
      if (/VA · Virginia/.test(seeAllText)) errors.push("See all documents still repeats Virginia after a VA county");
    }

    await page.goto(base + "#/summary", { waitUntil: "networkidle" });
    await page.waitForSelector(".gazette-doc-index", { timeout: 8000, state: "attached" });
    await page.emulateMedia({ media: "print" });
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".gazette-doc-index")).display !== "none");
    const gazetteIndex = await page.locator(".gazette-doc-index").innerText();
    if (/VA · Virginia/.test(gazetteIndex)) errors.push("Gazette document index still repeats Virginia after a VA county");
    if (!/Buchanan Co\., VA · Big Rock, VA · Kentucky/.test(gazetteIndex)) {
      errors.push("Gazette document index dropped Kentucky on the Chaney v. Chaney row");
    }
    if (!/Monroe County, TN: A\. R\. Chaney household · Census · 1850 · https/.test(gazetteIndex)) {
      errors.push("Gazette document index added a place label to the Monroe County TN census");
    }
    await page.waitForTimeout(300);
    const printCss = await page.evaluate(() => {
      const bodyP = document.querySelector(".chapter-body p");
      const kicker = document.querySelector(".chapter-kicker");
      const drop = bodyP ? getComputedStyle(bodyP, "::first-letter").fontSize : "";
      const kickerDrop = kicker ? getComputedStyle(kicker, "::first-letter").fontSize : "";
      const bodySize = bodyP ? getComputedStyle(bodyP).fontSize : "";
      return { drop, kickerDrop, bodySize };
    });
    if (printCss.bodySize && parseFloat(printCss.bodySize) > 16) {
      errors.push(`Print Gazette body font is ${printCss.bodySize}, expected ~10.5pt`);
    }
    if (printCss.kickerDrop && parseFloat(printCss.kickerDrop) > 20) {
      errors.push(`Print Gazette kicker still has a drop cap (${printCss.kickerDrop})`);
    }
    const disagreeSplit = await page.evaluate(() => {
      const items = [...document.querySelectorAll(".disagree-block li")];
      return items.flatMap((li) => {
        const name = li.querySelector("button, .person-link");
        const note = li.querySelector("span");
        const breakInside = getComputedStyle(li).breakInside;
        if (!name || !note) return ["missing entry parts"];
        const nameBox = name.getBoundingClientRect();
        const noteBox = note.getBoundingClientRect();
        const split = Math.abs(nameBox.left - noteBox.left) > 48 || noteBox.top + 1 < nameBox.bottom;
        if (breakInside !== "avoid" || split) {
          return [`${name.textContent?.trim() || "entry"} breakInside=${breakInside} split=${split}`];
        }
        return [];
      });
    });
    if (disagreeSplit.length) {
      errors.push(`Print Gazette disagree entries split across columns: ${disagreeSplit.join("; ")}`);
    }
    await page.screenshot({ path: join(artifacts, "print_gazette_page1.png"), fullPage: false });
    await page.emulateMedia({ media: "screen" });

    for (const hash of ["#/questions", "#/questions/oq-earl-mother"]) {
      await checkRemovedRoute(page, name, base, hash, true);
      await checkRemovedRoute(page, name, base, hash, false);
    }
    await page.screenshot({ path: join(artifacts, "desktop-questions-fallback.png"), fullPage: false });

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
    await page.goto(base + "#/", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await checkPage(page, `${name} tree`);
    await page.screenshot({ path: join(artifacts, "mobile_tree_default.png"), fullPage: false });
    const justinVisible = await page.locator('.pedigree-chart [data-person-id="justin-derek-hall"]').boundingBox();
    if (!justinVisible || justinVisible.x < -20 || justinVisible.x > 200) {
      errors.push("Mobile default pedigree does not show the root person near the left edge");
    }
    await checkNav(page, `${name} nav`, ".mobile-tab-bar");
    const bar = await page.locator(".mobile-tab-bar").boundingBox();
    const lastTab = await page.locator(".mobile-tab-bar button").last().boundingBox();
    if (!bar || !lastTab || Math.abs(bar.x + bar.width - (lastTab.x + lastTab.width)) > 2) {
      errors.push(`${name}: tab bar leaves a gap after the last tab`);
    }
    await checkUnknownSlots(page, `${name} pedigree`, ".pedigree-chart", false);
    const mobileRoot = page.locator('.pedigree-chart [data-person-id="justin-derek-hall"]');
    const mobileRootBox = await mobileRoot.boundingBox();
    if (!mobileRootBox) errors.push("Mobile pedigree root card has no box");
    else await page.mouse.click(mobileRootBox.x + mobileRootBox.width / 2, mobileRootBox.y + mobileRootBox.height / 2);
    await page.waitForSelector(".fan-preview", { timeout: 5000 }).catch(() => {
      errors.push("Mobile pedigree tap did not show the preview pill");
    });
    const previewBox = await page.locator(".fan-preview").boundingBox();
    const viewBox = await page.locator(".fan-preview button", { hasText: "View" }).boundingBox();
    const viewport = page.viewportSize();
    if (
      !previewBox ||
      !viewBox ||
      !viewport ||
      previewBox.x < 0 ||
      previewBox.y < 0 ||
      previewBox.x + previewBox.width > viewport.width + 1 ||
      previewBox.y + previewBox.height > viewport.height + 1 ||
      viewBox.y < 0 ||
      viewBox.y + viewBox.height > viewport.height + 1
    ) {
      errors.push("Mobile pedigree preview pill is not fully inside the phone viewport");
    }
    await page.screenshot({ path: join(artifacts, "mobile_pedigree_preview.png"), fullPage: false });
    const livingPreview = await page.locator(".fan-preview").innerText();
    if (/Lived:|Born |Died |Co\.,|Retired|Homemaker|CSA|Union/.test(livingPreview)) {
      errors.push(`${name} living pedigree preview shows bio text`);
    }
    const jeanCard = page.locator('.pedigree-chart [data-person-id="jean-ann-hatfield"]');
    const jeanBox = await jeanCard.boundingBox();
    if (!jeanBox) errors.push("Mobile pedigree Jean card has no box");
    else await page.mouse.click(jeanBox.x + jeanBox.width / 2, jeanBox.y + jeanBox.height / 2);
    await page.waitForTimeout(280);
    const jeanPreview = await page.locator(".fan-preview").innerText();
    if (!/Lived: Campbell Co\., TN → Buchanan Co\., VA → Montgomery Co\., OH/.test(jeanPreview)) {
      errors.push(`Mobile pedigree preview missing Jean bio: ${jeanPreview}`);
    }
    const jeanPreviewBox = await page.locator(".fan-preview").boundingBox();
    const jeanViewBox = await page.locator(".fan-preview button", { hasText: "View" }).boundingBox();
    if (
      !jeanPreviewBox ||
      !jeanViewBox ||
      !viewport ||
      jeanPreviewBox.x < 0 ||
      jeanViewBox.x + jeanViewBox.width > viewport.width + 1 ||
      jeanPreviewBox.y + jeanPreviewBox.height > viewport.height + 1
    ) {
      errors.push("Mobile pedigree Jean preview pill is not fully inside the phone viewport");
    }
    const pedigreePreviewChrome = await page.evaluate(() => {
      const card = document.querySelector('.pedigree-chart [data-person-id="jean-ann-hatfield"]');
      const rect = card?.querySelector(".pedigree-card-fill");
      const selectPills = [...document.querySelectorAll(".tree-view .context-controls .control-pill")].filter((pill) =>
        pill.querySelector("select"),
      );
      return {
        previewed: card?.classList.contains("is-preview") ?? false,
        outline: card ? getComputedStyle(card).outlineStyle : "",
        stroke: rect ? getComputedStyle(rect).stroke : "",
        strokeWidth: rect ? getComputedStyle(rect).strokeWidth : "",
        selectOpacity: selectPills.map((pill) => getComputedStyle(pill).opacity),
      };
    });
    if (!pedigreePreviewChrome.previewed) errors.push("Mobile pedigree previewed card missing is-preview");
    if (pedigreePreviewChrome.outline !== "none") {
      errors.push(`Mobile pedigree previewed card outline is ${pedigreePreviewChrome.outline}`);
    }
    if (!/^2(px)?$/.test(pedigreePreviewChrome.strokeWidth)) {
      errors.push(`Mobile pedigree previewed card stroke width is ${pedigreePreviewChrome.strokeWidth}`);
    }
    if (pedigreePreviewChrome.selectOpacity.some((value) => Number(value) > 0.05)) {
      errors.push(`Mobile pedigree preview left selector pills visible (${pedigreePreviewChrome.selectOpacity.join(", ")})`);
    }
    await checkChartSelectAccess(page, "Mobile pedigree preview", true);
    await page.screenshot({ path: join(artifacts, "mobile_pedigree_bio_preview.png"), fullPage: false });
    if (jeanBox) await page.mouse.click(jeanBox.x + jeanBox.width / 2, jeanBox.y + jeanBox.height / 2);
    await page.waitForSelector(".person-drawer", { timeout: 5000 }).catch(() => {
      errors.push("Mobile pedigree second tap did not open the drawer");
    });
    if (await page.locator(".person-drawer").count()) {
      await page.locator('.person-drawer [aria-label="Close"]').click();
    }
    await page.waitForSelector(".fan-preview", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Mobile pedigree preview stayed open after the drawer closed");
    });
    await checkChartSelectAccess(page, "Mobile pedigree preview closed", false);

    await page.goto(base + "#/tree?chart=fan&gens=4", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const mobileFanBio = await page.evaluate(() => ({
      zoom: document.querySelector(".zoom-pct")?.textContent ?? "",
      places: document.querySelectorAll(".fan-bio-place").length,
      roles: document.querySelectorAll(".fan-bio-role").length,
    }));
    if (mobileFanBio.places || mobileFanBio.roles) {
      errors.push(`Mobile fan default shows bio lines at ${mobileFanBio.zoom}`);
    }
    await page.screenshot({ path: join(artifacts, "mobile_fan_bio_overview.png"), fullPage: false });
    const jeanSlice = page.locator('.fan-chart .fan-slice[data-person-id="jean-ann-hatfield"]');
    const jeanSliceBox = await jeanSlice.boundingBox();
    if (!jeanSliceBox) errors.push("Mobile fan Jean slice has no box");
    else await page.mouse.click(jeanSliceBox.x + jeanSliceBox.width / 2, jeanSliceBox.y + jeanSliceBox.height / 2);
    await page.waitForSelector(".fan-preview", { timeout: 5000 }).catch(() => {
      errors.push("Mobile fan tap did not show the preview pill");
    });
    await page.waitForTimeout(280);
    const fanPreviewText = await page.locator(".fan-preview").innerText().catch(() => "");
    if (!/Lived: Campbell Co\., TN → Buchanan Co\., VA → Montgomery Co\., OH/.test(fanPreviewText)) {
      errors.push(`Mobile fan preview missing Jean bio: ${fanPreviewText}`);
    }
    const fanPreviewBox = await page.locator(".fan-preview").boundingBox();
    const fanViewBox = await page.locator(".fan-preview button", { hasText: "View" }).boundingBox();
    const mobileViewport = page.viewportSize();
    if (
      !fanPreviewBox ||
      !fanViewBox ||
      !mobileViewport ||
      fanPreviewBox.x < 0 ||
      fanViewBox.x + fanViewBox.width > mobileViewport.width + 1 ||
      fanPreviewBox.y + fanPreviewBox.height > mobileViewport.height + 1
    ) {
      errors.push("Mobile fan preview pill is not fully inside the phone viewport");
    }
    const fanPreviewChrome = await page.evaluate(() => {
      const slice = document.querySelector('.fan-chart .fan-slice[data-person-id="jean-ann-hatfield"]');
      const path = slice?.querySelector(":scope > path.fan-slice-fill");
      const selectPills = [...document.querySelectorAll(".tree-view .context-controls .control-pill")].filter((pill) =>
        pill.querySelector("select"),
      );
      const preview = document.querySelector(".fan-preview");
      return {
        previewed: slice?.classList.contains("is-preview") ?? false,
        outline: slice ? getComputedStyle(slice).outlineStyle : "",
        stroke: path ? getComputedStyle(path).stroke : "",
        strokeWidth: path ? getComputedStyle(path).strokeWidth : "",
        selectOpacity: selectPills.map((pill) => getComputedStyle(pill).opacity),
        previewBottom: preview ? getComputedStyle(preview).bottom : "",
      };
    });
    if (!fanPreviewChrome.previewed) errors.push("Mobile fan previewed wedge missing is-preview");
    if (fanPreviewChrome.outline !== "none") {
      errors.push(`Mobile fan previewed wedge outline is ${fanPreviewChrome.outline}`);
    }
    if (!/^2(px)?$/.test(fanPreviewChrome.strokeWidth)) {
      errors.push(`Mobile fan previewed wedge stroke width is ${fanPreviewChrome.strokeWidth}`);
    }
    if (fanPreviewChrome.selectOpacity.some((value) => Number(value) > 0.05)) {
      errors.push(`Mobile fan preview left selector pills visible (${fanPreviewChrome.selectOpacity.join(", ")})`);
    }
    await checkChartSelectAccess(page, "Mobile fan preview", true);
    await page.screenshot({ path: join(artifacts, "mobile_fan_bio_preview.png"), fullPage: false });
    await page.goto("about:blank");
    await page.goto(base + "#/tree?chart=fan&gens=4", { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    await page.locator('.fan-chart .fan-slice[data-person-id="jean-ann-hatfield"]').focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(280);
    if ((await page.locator(".fan-preview").count()) === 0) {
      errors.push("Mobile fan keyboard Enter did not show the preview pill");
    }
    if ((await page.locator(".person-drawer").count()) > 0) {
      errors.push("Mobile fan keyboard Enter opened the drawer instead of the preview pill");
    }
    await checkChartSelectAccess(page, "Mobile fan keyboard preview", true);
    const jeanSliceBoxAfterPreview = await page.locator('.fan-chart .fan-slice[data-person-id="jean-ann-hatfield"]').boundingBox();
    if (jeanSliceBoxAfterPreview) {
      await page.mouse.click(
        jeanSliceBoxAfterPreview.x + jeanSliceBoxAfterPreview.width / 2,
        jeanSliceBoxAfterPreview.y + jeanSliceBoxAfterPreview.height / 2,
      );
    }
    await page.waitForSelector(".person-drawer", { timeout: 5000 }).catch(() => {
      errors.push("Mobile fan second tap did not open the drawer");
    });
    if (await page.locator(".person-drawer").count()) {
      await page.locator('.person-drawer [aria-label="Close"]').click();
    }
    await page.waitForSelector(".fan-preview", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Mobile fan preview stayed open after the drawer closed");
    });
    await checkChartSelectAccess(page, "Mobile fan preview closed", false);
    await checkNoQuestionUi(page, `${name} tree`);
    await page.screenshot({ path: join(artifacts, "mobile-tree.png"), fullPage: false });

    await checkRemovedRoute(page, name, base, "#/questions", true);
    await checkRemovedRoute(page, name, base, "#/questions/oq-earl-mother", true);

    await page.locator('.top-bar [aria-label="Search"]').click();
    await page.waitForSelector(".search-modal input", { timeout: 5000 });
    await page.fill(".search-modal input", "Syck");
    await page.waitForTimeout(300);
    const mobileSyck = page.locator(".search-results button", { hasText: /Orpha|Syck/i }).first();
    if ((await mobileSyck.count()) === 0) errors.push("Mobile search Syck: no results");
    await checkNoQuestionUi(page, `${name} search`, ".search-modal");
    await page.keyboard.press("Escape");

    await page.goto(base + "#/person/kelley-m-hall", { waitUntil: "networkidle" });
    await page.waitForSelector(".person-drawer", { timeout: 5000 });
    const drawerText = await page.locator(".person-drawer").innerText();
    if (!/b\.\s*1934\s*·\s*Living/.test(drawerText)) {
      errors.push(`Mobile Kelley lifespan missing`);
    }
    await page.screenshot({ path: join(artifacts, "mobile-drawer.png"), fullPage: false });
    await page.screenshot({ path: join(artifacts, "mobile_drawer_half.png"), fullPage: false });
    const handle = await page.locator(".sheet-handle").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { height: el.getBoundingClientRect().height, flexShrink: cs.flexShrink };
    });
    if (handle.height < 44) errors.push(`Mobile drawer handle height ${handle.height} < 44`);
    if (handle.flexShrink !== "0") errors.push(`Mobile drawer handle flex-shrink is ${handle.flexShrink}, expected 0`);
    const bodyBox = await page.locator(".drawer-body").boundingBox();
    if (!bodyBox || bodyBox.height < 120) {
      errors.push(`Mobile half drawer body height ${bodyBox?.height ?? 0} is too small`);
    }

    await checkDrawerHasNoQuestions(page, name, base, "abel-r-chaney");

    await page.goto(base + "#/documents", { waitUntil: "networkidle" });
    await page.waitForSelector(".doc-card", { timeout: 10000 });
    const mobilePlaceholder = await page.locator(".documents-search input").getAttribute("placeholder");
    if (!mobilePlaceholder || !/documents/i.test(mobilePlaceholder)) {
      errors.push(`Mobile documents placeholder is "${mobilePlaceholder ?? ""}"`);
    }
    const placeholderFits = await page.locator(".documents-search input").evaluate((el) => {
      if (!(el instanceof HTMLInputElement) || !el.placeholder) return false;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) return false;
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const available = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return ctx.measureText(el.placeholder).width <= available + 1;
    });
    if (!placeholderFits) errors.push(`Mobile documents placeholder does not fit: "${mobilePlaceholder ?? ""}"`);
    await page.screenshot({ path: join(artifacts, "mobile_documents_search.png"), fullPage: false });
    await page.getByRole("button", { name: /Filters/ }).click();
    await page.waitForSelector(".filter-sheet", { timeout: 5000 });
    const sheetText = await page.locator(".filter-sheet").innerText();
    for (const label of ["Surname", "Place", "Years", "Person", "Archive", "Sort"]) {
      if (!sheetText.includes(label)) errors.push(`Mobile filter sheet missing ${label}`);
    }
    const headerLayout = await page.locator(".filter-sheet-header").evaluate((header) => {
      const title = header.querySelector("h2");
      const close = header.querySelector('[aria-label="Close"]');
      const clear = [...header.querySelectorAll("button")].find((btn) => btn.textContent?.trim() === "Clear all");
      if (!(title instanceof HTMLElement) || !(close instanceof HTMLElement) || !(clear instanceof HTMLElement)) {
        return { ok: false, reason: "missing header controls" };
      }
      const titleBox = title.getBoundingClientRect();
      const closeBox = close.getBoundingClientRect();
      const clearBox = clear.getBoundingClientRect();
      const sameRow = titleBox.bottom > closeBox.top && titleBox.top < closeBox.bottom && closeBox.left > titleBox.right;
      const clearBelow = clearBox.top >= titleBox.bottom - 2 && clearBox.left <= titleBox.left + 8;
      const overlap = !(clearBox.right <= closeBox.left || clearBox.left >= closeBox.right || clearBox.bottom <= closeBox.top || clearBox.top >= closeBox.bottom);
      return { ok: sameRow && clearBelow && !overlap, sameRow, clearBelow, overlap };
    });
    if (!headerLayout.ok) errors.push(`Mobile filter sheet header layout ${JSON.stringify(headerLayout)}`);
    await page.locator(".filter-sheet-panel").evaluate((el) => {
      const place = [...el.querySelectorAll("h3")].find((h) => h.textContent === "Place");
      if (place) place.scrollIntoView({ block: "start" });
    });
    await page.waitForTimeout(100);
    const sticky = await page.locator(".filter-sheet").evaluate((sheet) => {
      const header = sheet.querySelector(".filter-sheet-header");
      const place = [...sheet.querySelectorAll("h3")].find((h) => h.textContent === "Place");
      if (!(header instanceof HTMLElement) || !(place instanceof HTMLElement)) return { ok: false };
      const headerBox = header.getBoundingClientRect();
      const placeBox = place.getBoundingClientRect();
      const panel = sheet.querySelector(".filter-sheet-panel");
      const panelBox = panel instanceof HTMLElement ? panel.getBoundingClientRect() : null;
      return {
        ok: headerBox.top >= (panelBox?.top ?? 0) - 1 && placeBox.top >= headerBox.bottom - 1,
        headerTop: headerBox.top,
        placeTop: placeBox.top,
        headerBottom: headerBox.bottom,
      };
    });
    if (!sticky.ok) errors.push(`Mobile filter sheet sticky header ${JSON.stringify(sticky)}`);
    await page.keyboard.press("Escape");
    await page.waitForSelector(".filter-sheet", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Escape did not close the mobile documents filter sheet");
    });
    await page.getByRole("button", { name: /Filters/ }).click();
    await page.waitForSelector(".filter-sheet", { timeout: 5000 });
    await page.locator('.filter-sheet [aria-label="Close"]').waitFor({ state: "visible" });
    await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Close");
    const filterTabEscape = [];
    for (let i = 0; i < 24; i++) {
      await page.keyboard.press("Tab");
      const inSheet = await page.evaluate(() => Boolean(document.activeElement?.closest(".filter-sheet")));
      if (!inSheet) filterTabEscape.push(i);
    }
    if (filterTabEscape.length) errors.push("Tab left the mobile documents filter sheet");
    await page.keyboard.press("Control+k");
    await page.waitForSelector(".search-modal input", { timeout: 5000 });
    await page.waitForFunction(() => Boolean(document.activeElement?.closest(".search-modal")));
    const filterSearchTabEscape = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      const inSearch = await page.evaluate(() => Boolean(document.activeElement?.closest(".search-modal")));
      if (!inSearch) filterSearchTabEscape.push(i);
    }
    if (filterSearchTabEscape.length) errors.push("Tab left search while the documents filter sheet was open");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".search-modal", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Escape did not close search above the documents filter sheet");
    });
    if (!(await page.locator(".filter-sheet").count())) errors.push("Escape from search closed the documents filter sheet");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".filter-sheet", { state: "detached", timeout: 5000 }).catch(() => {
      errors.push("Escape did not close the documents filter sheet after search closed");
    });

    await page.goto(base + "#/timeline", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    await checkPage(page, `${name} timeline`);
    await checkNoQuestionUi(page, `${name} timeline`);
    await page.screenshot({ path: join(artifacts, "mobile-timeline.png"), fullPage: false });

    await page.goto(base + "#/places", { waitUntil: "networkidle" });
    await page.waitForSelector(".leaflet-container", { timeout: 8000 });
    await page.waitForTimeout(1500);
    await checkNoQuestionUi(page, `${name} places`);
    await page.screenshot({ path: join(artifacts, "mobile-places.png"), fullPage: false });
    const mobileChips = await page.locator(".lineage-chips button").count();
    if (mobileChips < 4) errors.push("Mobile Places lineage chips missing");

    await page.goto(base + "#/summary", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    const mobileSum = await page.locator(".summary-page").innerText();
    if (!/Jonathan H\.\s*Chaney/i.test(mobileSum) || !/Noah Wilson Brown/i.test(mobileSum)) {
      errors.push("Mobile Summary missing Civil War ancestors");
    }
    await checkNoQuestionUi(page, `${name} summary`);
    await checkNav(page, `${name} summary nav`, ".mobile-tab-bar");
    await page.screenshot({ path: join(artifacts, "mobile-summary.png"), fullPage: false });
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
