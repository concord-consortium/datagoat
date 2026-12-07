// Prototype Edit Metric screen (index.html 5674-5902) vs the app's lock
// badge, chart preview, and the Type and Scale levels headings. Only these
// pieces are mapped; the rest of the prototype screen (field order, Log
// Preview, icon picker) is out of scope. `allow` lists properties expected to differ, each with a reason.

// Prototype body uses 'Barlow', sans-serif; the app inherits the
// --font-body/--font-display token stacks. Same first family.
const FONT_STACK = "font-family";
// The prototype draws a fixed 360px phone, so its column is 312px at every
// viewport; the app column is the viewport width up to 440px. Widths are
// still checked at frameWidth, where the two columns are the same size.
const COLUMN_WIDTH = "width";
// The prototype body sets no text color, so these elements inherit black
// (and border-top-color follows it). The card and picker draw no text or
// border of their own; their children set their colors.
const INHERITED_COLOR = ["color", "border-top-color"];
// The app chart keeps its aspect ratio, so it grows taller as the column
// widens (as on the metric detail screen). The prototype chart has a fixed
// height. 2px apart at frameWidth.
const CHART_HEIGHT = "height";
// The app centers the title and date on the card itself; the prototype
// centers them on an inner .metric-chart-section. Same result.
const CARD_TEXT_ALIGN = "text-align";

export default {
  appPage: "parity-metric-edit.html",
  frameWidth: 360,
  // Show the Edit Metric screen (it starts filled in for Hydration, with
  // Name and Unit locked) and draw its chart preview through the one
  // function the prototype exposes for it.
  prototypeSetup: () => {
    document.querySelectorAll(".screen.active").forEach((el) => el.classList.remove("active"));
    document.getElementById("edit-metric-screen").classList.add("active");
    window.syncGraphPreview("Hydration", "Hydration");
    // The levels section shows only for the Categorical type.
    document.querySelector("#edit-metric-content .levels-section").hidden = false;
    const phone = document.querySelector(".phone");
    phone.classList.add("desktop-mode");
    phone.style.height = "auto";
  },
  ready: { prototype: "#edit-chart-area .chart-area", app: '[class*="card"] svg' },
  listSelector: "#edit-metric-content > .field-wrap",
  region: { prototype: "#edit-graph-field", app: 'section[aria-labelledby]' },
  pairs: [
    {
      name: "locked-input",
      prototype: "#edit-field-name",
      app: "#parity-name",
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    {
      name: "lock-icon",
      prototype: "#edit-metric-content .locked-input .field-lock-icon",
      app: '[class*="lockedWrap"] svg',
      allow: [FONT_STACK],
    },
    {
      name: "type-label",
      prototype: "#edit-type-label",
      app: "#parity-type-legend",
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    {
      name: "levels-label",
      prototype: "#edit-metric-content .levels-section > .field-label",
      app: "#parity-levels-label",
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    {
      name: "preview-label",
      prototype: "#edit-graph-field > .field-label",
      app: "section[aria-labelledby] > h2",
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    {
      name: "preview-card",
      prototype: "#edit-graph-field .graph-preview",
      app: 'section[aria-labelledby] > [class*="card"]',
      allow: [FONT_STACK, COLUMN_WIDTH, ...INHERITED_COLOR, CHART_HEIGHT, CARD_TEXT_ALIGN],
    },
    {
      name: "chart-title",
      prototype: "#edit-chart-title",
      app: '[class*="chartTitle"]',
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    {
      name: "chart-date",
      prototype: "#edit-chart-date",
      app: '[class*="chartDate"]',
      allow: [FONT_STACK, COLUMN_WIDTH],
    },
    {
      name: "range-picker",
      prototype: "#edit-range-picker",
      app: '[class*="timeRangePicker"]',
      allow: [FONT_STACK, COLUMN_WIDTH, "color"],
    },
  ],
};
