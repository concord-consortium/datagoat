import type { SchedulePeriod } from "../types/metricSchedule";

// Day count per pill. Matches the prototype's data-range attribute values
// (HTML around line 4211-4216). The pill label "7d" / "2w" / etc. is
// purely display - the key/days are the load-bearing values.
//
// Values are approximate (prototype-fidelity), not load-bearing - drift
// of +/-1-2 days at chart edges is intentional. The 365 cap matches
// DataContext.LISTENER_WINDOW_DAYS, which IS load-bearing.
export const TIME_RANGE_DAYS = {
  "7d": 7,
  "2w": 14,
  "30d": 30,
  "3mo": 90,
  "6mo": 180,
  "1y": 365,
} as const;

export type TimeRangeKey = keyof typeof TIME_RANGE_DAYS;

// The main chart's range for a metric of this cadence: wide enough to show
// its points, applied whenever the metric is shown.
export function rangeForPeriod(period: SchedulePeriod): TimeRangeKey {
  switch (period) {
    case "weekly":
      return "3mo";
    case "monthly":
      return "6mo";
    case "yearly":
    case "irregular":
      return "1y";
    case "daily":
      return "7d";
  }
}
