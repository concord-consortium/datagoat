// Prototype Tracked Metrics Setup (index.html 4828+, accordion script
// 13220-13290) vs the app's TrackedMetricsTable and Add Personal Metric
// button (src/parity/trackedMetricsSetup.tsx). Compares the first section
// (Wellness) and its first row. `allow` lists properties expected to
// differ, each with a reason.

// Prototype rules name 'Barlow' / 'Barlow Condensed' directly; the app uses
// the --font-body / --font-display token stacks. Same first family.
const FONT_STACK = "font-family";
// The prototype draws a fixed 360px phone; the app column is the viewport
// width up to 440px. Widths are still checked at frameWidth.
const COLUMN_WIDTH = "width";
// "start" and "left" are the same in left-to-right text.
const TEXT_ALIGN = "text-align";
// The prototype puts the heading's text styles on an inner <h2> and the
// toggle (a div) keeps the body font. The app's toggle is the <button>
// inside the <h2>, so the button carries them. The chevron (an svg, no
// text) inherits them from whichever element it sits in.
const HEADING_TEXT = ["font-size", "font-weight", "line-height", "letter-spacing", "text-transform"];
// Icon-only controls. The prototype uses <button>/<span>, the app <a>/<button>,
// so the inherited font size and text-align differ, but there is no text,
// and inline-flex centers the icon in both.
const NO_TEXT = ["font-size", TEXT_ALIGN];

const P = "#tracked-metrics-setup-screen";
const pRow = `${P} #wellness-metrics tr:first-child`;
const aRow = '[class*="_dataTable_"] tbody tr:first-child';
const th = (n) => ({
  prototype: `${P} #wellness-table thead th:nth-child(${n})`,
  app: `[class*="_dataTable_"] thead th:nth-child(${n})`,
});

export default {
  appPage: "parity-setup.html",
  frameWidth: 360,
  // Show the setup screen (its accordion, count, and "Log:" scripts have
  // already run at load), then unclip the phone as the quick-views map does.
  prototypeSetup: () => {
    document.querySelectorAll(".screen.active").forEach((el) => el.classList.remove("active"));
    document.getElementById("tracked-metrics-setup-screen").classList.add("active");
    const phone = document.querySelector(".phone");
    phone.classList.add("desktop-mode");
    phone.style.height = "auto";
  },
  ready: { prototype: `${P} .setup-section .log-sched-toggle`, app: '[class*="_sectionToggle_"]' },
  listSelector: `${P} .setup-section .log-sched-toggle`,
  region: { prototype: `${P} .setup-section >> nth=0`, app: "section" },
  pairs: [
    {
      name: "toggle",
      prototype: `${P} .setup-section .log-sched-toggle`,
      app: '[class*="_sectionToggle_"]',
      allow: [
        FONT_STACK, COLUMN_WIDTH, TEXT_ALIGN, ...HEADING_TEXT,
        // The app puts the same 12px / 4px margins on the <h2> around the
        // button (.sectionHeading).
        "margin-top", "margin-bottom",
        // The app pushes the chevron right with margin-left: auto (shared
        // accordion styles) rather than space-between. Same position.
        "justify-content",
      ],
    },
    {
      name: "title",
      prototype: `${P} .setup-section .info-section-heading`,
      app: '[class*="_sectionToggle_"] > span:first-child',
      allow: [
        FONT_STACK, TEXT_ALIGN,
        // The prototype's <h2> holds the title and the count as a flex row;
        // the app's span holds only the title, and the count is its
        // sibling in the button's own flex row (same 8px gap).
        "display", "gap", "align-items", "width",
        // The shared accordion line-height (1.1, from LogSection) is a bit
        // tighter than "normal". The toggle is 44px tall in both.
        "line-height", "height",
        // The app lets a long title wrap at narrow widths instead of
        // overflowing. At these widths it fits on one line.
        "white-space",
      ],
      widthDiffersAtFrame: true,
    },
    {
      name: "count",
      prototype: `${P} .setup-section .setup-count`,
      app: '[class*="_trackedCount_"]',
      allow: [
        FONT_STACK, TEXT_ALIGN,
        // Different numbers: the prototype shows "7 of 14", the parity
        // page "6 of 8" (the app's Wellness registry is smaller).
        "width",
        // Inherited from the toggle (see "title").
        "line-height",
        // The prototype upper-cases the count and sets "none" on the
        // number span; the app sets "none" on the whole count. Same text.
        "text-transform",
      ],
      widthDiffersAtFrame: true,
    },
    {
      name: "countCheck",
      prototype: `${P} .setup-section .setup-count-check`,
      app: '[class*="_trackedCountCheck_"]',
      allow: [
        FONT_STACK, TEXT_ALIGN, ...HEADING_TEXT,
        // The prototype draws a checked checkbox input: a 2px accent
        // border on an accent background. The app draws a span with the
        // accent background and no border. Same 16px box (width and
        // height are checked) and same look.
        "border-top-width", "border-right-width", "border-bottom-width", "border-left-width",
        "border-top-style", "border-top-color",
        // No text in either.
        "color",
      ],
    },
    {
      name: "chevron",
      prototype: `${P} .setup-section .log-sched-chevron`,
      app: '[class*="_sectionToggle_"] > svg',
      allow: [
        FONT_STACK, TEXT_ALIGN, ...HEADING_TEXT,
        // margin-left: auto; see "toggle".
        "margin-left",
      ],
    },
    { name: "thDrag", ...th(1), allow: [FONT_STACK] },
    { name: "thTrack", ...th(2), allow: [FONT_STACK] },
    { name: "thMetric", ...th(3), allow: [FONT_STACK, COLUMN_WIDTH] },
    { name: "thInfo", ...th(4), allow: [FONT_STACK] },
    { name: "thEdit", ...th(5), allow: [FONT_STACK] },
    { name: "dragHandle", prototype: `${pRow} .drag-handle`, app: `${aRow} [class*="_dragHandle_"]`, allow: [FONT_STACK, ...NO_TEXT] },
    { name: "check", prototype: `${pRow} .track-check`, app: `${aRow} [class*="_trackCheck_"]`, allow: [FONT_STACK] },
    { name: "nameCell", prototype: `${pRow} td.metric-name`, app: `${aRow} td:nth-child(3)`, allow: [FONT_STACK, COLUMN_WIDTH] },
    {
      name: "nameLink",
      prototype: `${pRow} .metric-name-link`,
      app: `${aRow} [class*="_definitionLink_"]`,
      allow: [
        FONT_STACK, COLUMN_WIDTH,
        // The prototype's name is an inline span followed by the block
        // "Log:" div; the app's link is a block. Same layout (name on its
        // own line above "Log:"), but the block fills the cell's width.
        "display",
      ],
      widthDiffersAtFrame: true,
    },
    { name: "schedule", prototype: `${pRow} .metric-schedule`, app: `${aRow} [class*="_metricSchedule_"]`, allow: [FONT_STACK, COLUMN_WIDTH] },
    { name: "infoBtn", prototype: `${pRow} .metric-info-btn`, app: `${aRow} td:nth-child(4) a`, allow: [FONT_STACK, ...NO_TEXT] },
    { name: "editBtn", prototype: `${pRow} .metric-edit-btn`, app: `${aRow} td:nth-child(5) a`, allow: [FONT_STACK, ...NO_TEXT] },
    {
      name: "addBtn",
      prototype: `${P} .add-measurement-btn`,
      app: '[class*="_addMeasurementBtn_"]',
      allow: [
        FONT_STACK, COLUMN_WIDTH,
        // Flex centers the label in both.
        TEXT_ALIGN,
        // DGT-94: the app has one "Add Personal Metric" button above the
        // first section (4px from the top for a return user). The
        // prototype has an add button below each section's table (16px).
        "margin-top",
      ],
    },
  ],
};
