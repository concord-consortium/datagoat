import type { MetricType } from "./types";

// A metric's category is its `type`, shown to users under these names.
// `type` also decides which entries collection a metric's data is saved in,
// so a custom metric's category is chosen at creation and never changed.
export const METRIC_CATEGORY_ORDER: readonly MetricType[] = [
  "health",
  "performance",
  "competition",
];

export const METRIC_CATEGORY_LABELS: Record<MetricType, string> = {
  health: "Wellness",
  performance: "Performance",
  competition: "Competition",
};
