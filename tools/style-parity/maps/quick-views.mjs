// Prototype Quick Views (index.html 2598-2640, 12967-13052) vs QuickViewsGrid.
// `allow` lists properties expected to differ, each with a reason.
const card = (n, el) => ({
  prototype: `#quick-views-grid .qv-card:nth-child(${n})${el ? ` .qv-${el}` : ""}`,
  app: `[class*="qvGrid"] > [class*="qvCard"]:nth-child(${n})${el ? ` [class*="qv${el[0].toUpperCase()}${el.slice(1)}"]` : ""}`,
});

export default {
  appPage: "parity.html",
  // The prototype's showScreen() is private to its IIFE, so activate the
  // dashboard screen directly (index.html 1364-1365) and render the grid
  // through the one function it exposes on window.
  prototypeSetup: () => {
    document.querySelectorAll(".screen.active").forEach((el) => el.classList.remove("active"));
    document.getElementById("dashboard-screen").classList.add("active");
    window.renderQuickViews();
  },
  ready: { prototype: "#quick-views-grid .qv-card", app: '[class*="qvCard"]' },
  listSelector: "#quick-views-grid .qv-card",
  region: { prototype: "#quick-views-grid", app: '[class*="qvGrid"]' },
  pairs: [
    { name: "grid", prototype: "#quick-views-grid", app: '[class*="qvGrid"]' },
    { name: "card", ...card(1) },
    { name: "top", ...card(1, "top") },
    { name: "icon", ...card(1, "ic") },
    { name: "name", ...card(1, "name") },
    { name: "value", ...card(1, "val"), allow: ["width"] },
    {
      name: "spark",
      prototype: "#quick-views-grid .qv-card:nth-child(1) .qv-spark-wrap",
      app: '[class*="qvGrid"] > [class*="qvCard"]:nth-child(1) [class*="qvSparkWrap"]',
    },
    { name: "foot", ...card(1, "foot") },
    { name: "trend", ...card(1, "trend"), allow: ["width"] },
  ],
};
