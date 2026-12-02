// Prototype Quick Views (index.html 2598-2640, 12967-13052) vs QuickViewsGrid.
// `allow` lists properties expected to differ, each with a reason.

// Prototype body/.qv-name use 'Barlow', sans-serif; the app inherits the
// --font-body/--font-display token stacks. Same first family, and every
// glyph in these elements renders from the same Barlow face in both.
const FONT_STACK = "font-family";
// The prototype draws a fixed 360px phone (.phone, index.html 233), so its
// grid is 360 - 2 x 24px (.screen-content, 1452) = 312px at every viewport.
// The app column is the viewport width up to 440px. Widths are still checked
// at frameWidth, where the two columns are the same size.
const COLUMN_WIDTH = "width";
// The trend arrows (▲ ▼ →) aren't in Barlow. The app's --font-body stack
// draws them from system-ui, the prototype's plain sans-serif from Hiragino
// Sans, whose taller line box makes its pill 5px taller (and so each card
// and the grid's rows) and 4px wider.
const ARROW_GLYPH = ["height"];
const card = (n, el) => ({
  prototype: `#quick-views-grid .qv-card:nth-child(${n})${el ? ` .qv-${el}` : ""}`,
  app: `[class*="qvGrid"] > [class*="qvCard"]:nth-child(${n})${el ? ` [class*="qv${el[0].toUpperCase()}${el.slice(1)}"]` : ""}`,
});

export default {
  appPage: "parity.html",
  frameWidth: 360,
  // The prototype's showScreen() is private to its IIFE, so activate the
  // dashboard screen directly (index.html 1364-1365) and render the grid
  // through the one function it exposes on window.
  prototypeSetup: () => {
    document.querySelectorAll(".screen.active").forEach((el) => el.classList.remove("active"));
    document.getElementById("dashboard-screen").classList.add("active");
    window.renderQuickViews();
    // Unclip the 740px phone and drop the browser chrome drawn over it
    // (index.html 249-260) so screenshots show the whole grid. Width unchanged.
    const phone = document.querySelector(".phone");
    phone.classList.add("desktop-mode");
    phone.style.height = "auto";
  },
  ready: { prototype: "#quick-views-grid .qv-card", app: '[class*="qvCard"]' },
  listSelector: "#quick-views-grid .qv-card",
  region: { prototype: "#quick-views-grid", app: '[class*="qvGrid"]' },
  pairs: [
    {
      name: "grid",
      prototype: "#quick-views-grid",
      app: '[class*="qvGrid"]',
      // Inherited body color (prototype body sets none). The grid has no
      // text or border of its own; cards and .qvEmpty set their colors.
      allow: [FONT_STACK, COLUMN_WIDTH, ...ARROW_GLYPH, "color", "border-top-color"],
    },
    { name: "card", ...card(1), allow: [FONT_STACK, COLUMN_WIDTH, ...ARROW_GLYPH] },
    { name: "top", ...card(1, "top"), allow: [FONT_STACK, COLUMN_WIDTH] },
    { name: "icon", ...card(1, "ic"), allow: [FONT_STACK] },
    { name: "name", ...card(1, "name"), allow: [FONT_STACK, COLUMN_WIDTH] },
    { name: "value", ...card(1, "val"), allow: [FONT_STACK] },
    {
      name: "spark",
      prototype: "#quick-views-grid .qv-card:nth-child(1) .qv-spark-wrap",
      app: '[class*="qvGrid"] > [class*="qvCard"]:nth-child(1) [class*="qvSparkWrap"]',
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    { name: "foot", ...card(1, "foot"), allow: [FONT_STACK, COLUMN_WIDTH, ...ARROW_GLYPH] },
    {
      name: "trend",
      prototype: "#quick-views-grid .qv-card:nth-child(1) .qv-trend",
      app: '[class*="qvGrid"] > [class*="qvCard"]:nth-child(1) [class*="trendPill"]',
      allow: [FONT_STACK, "width", ...ARROW_GLYPH],
      widthDiffersAtFrame: true,
    },
  ],
};
