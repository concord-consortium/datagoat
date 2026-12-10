#!/usr/bin/env node
// Compares computed styles of prototype elements against the app's
// parity page. Usage: npm run parity -- <map> [--list]
// Requires `npm run dev` running (default http://localhost:5173).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const PROTOTYPE_REPO = "https://github.com/concord-consortium/demos.git";
const PROTOTYPE_SHA = "28fbef71cab7dbe07735148803c352dd49c0d1ca";
const DEV_URL = process.env.PARITY_DEV_URL ?? "http://localhost:5173";
const WIDTHS = [360, 375, 440];
const PROPS = [
  "font-family", "font-size", "font-weight", "font-style", "line-height", "letter-spacing",
  "text-transform", "text-align", "white-space", "color", "background-color",
  "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
  "border-top-style", "border-top-color", "border-radius",
  "padding-top", "padding-right", "padding-bottom", "padding-left",
  "margin-top", "margin-right", "margin-bottom", "margin-left",
  "gap", "display", "flex-direction", "align-items", "justify-content", "align-self",
  "overflow", "-webkit-line-clamp", "opacity", "box-shadow",
];

const here = dirname(fileURLToPath(import.meta.url));
const [mapName, ...flags] = process.argv.slice(2);
if (!mapName) {
  console.error("usage: npm run parity -- <map> [--list]");
  process.exit(2);
}
const map = (await import(pathToFileURL(join(here, "maps", `${mapName}.mjs`)))).default;

// A map may pin its own prototype commit with `prototypeSha`.
const prototypeSha = map.prototypeSha ?? PROTOTYPE_SHA;

function ensurePrototype() {
  const dir = join(here, ".cache", prototypeSha);
  if (!existsSync(join(dir, "index.html"))) {
    mkdirSync(dir, { recursive: true });
    const git = (...a) => execFileSync("git", ["-C", dir, ...a], { stdio: "inherit" });
    git("init", "-q");
    git("fetch", "-q", "--depth", "1", PROTOTYPE_REPO, prototypeSha);
    git("checkout", "-q", "FETCH_HEAD");
  }
  return pathToFileURL(join(dir, "index.html")).href;
}

async function snapshot(page, selector) {
  return page.$eval(
    selector,
    (el, props) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        text: el.textContent.trim().slice(0, 40),
        width: Math.round(r.width),
        height: Math.round(r.height),
        styles: Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)])),
      };
    },
    PROPS,
  );
}

const browser = await chromium.launch({ channel: "chrome" });
const outDir = join(here, "out", mapName);
mkdirSync(outDir, { recursive: true });
let failures = 0;

for (const width of WIDTHS) {
  // Tall enough that neither page's scroll container clips a region screenshot.
  const ctx = await browser.newContext({ viewport: { width, height: 2000 }, deviceScaleFactor: 2 });
  const proto = await ctx.newPage();
  await proto.goto(ensurePrototype());
  await proto.evaluate(map.prototypeSetup);
  await proto.waitForSelector(map.ready.prototype);
  const app = await ctx.newPage();
  await app.goto(`${DEV_URL}/${map.appPage}`);
  await app.waitForSelector(map.ready.app);
  await Promise.all([proto.evaluate(() => document.fonts.ready), app.evaluate(() => document.fonts.ready)]);

  if (flags.includes("--list")) {
    console.log(await proto.$$eval(map.listSelector, (els) => els.map((e) => e.innerText.replace(/\s+/g, " "))));
    break;
  }

  for (const pair of map.pairs) {
    const [p, a] = await Promise.all([snapshot(proto, pair.prototype), snapshot(app, pair.app)]);
    const allowed = new Set(pair.allow ?? []);
    // At the prototype's own frame width, column widths must match.
    if (width === map.frameWidth && !pair.widthDiffersAtFrame) allowed.delete("width");
    const diffs = [];
    for (const prop of PROPS) {
      if (!allowed.has(prop) && p.styles[prop] !== a.styles[prop]) diffs.push([prop, p.styles[prop], a.styles[prop]]);
    }
    for (const dim of ["width", "height"]) {
      if (!allowed.has(dim) && Math.abs(p[dim] - a[dim]) > 1) diffs.push([dim, `${p[dim]}px`, `${a[dim]}px`]);
    }
    if (diffs.length) {
      failures += diffs.length;
      console.log(`\n[${width}px] ${pair.name}  (prototype "${p.text}" | app "${a.text}")`);
      console.table(diffs.map(([prop, prototype, app]) => ({ prop, prototype, app })));
    }
    await proto.locator(pair.prototype).first().screenshot({ path: join(outDir, `${width}-${pair.name}-prototype.png`) });
    await app.locator(pair.app).first().screenshot({ path: join(outDir, `${width}-${pair.name}-app.png`) });
  }
  await proto.locator(map.region.prototype).screenshot({ path: join(outDir, `${width}-region-prototype.png`) });
  await app.locator(map.region.app).screenshot({ path: join(outDir, `${width}-region-app.png`) });
  await ctx.close();
}

await browser.close();
console.log(failures ? `\n${failures} style difference(s). Screenshots: ${outDir}` : `\nNo differences. Screenshots: ${outDir}`);
process.exit(failures ? 1 : 0);
