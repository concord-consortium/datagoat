import { MetricInputRow } from "./MetricInputRow";
import type { HealthSummary } from "./useHealthSummaries";
import { metricRendersRow, type TrackedMetric } from "./useTrackedMetrics";
import { customAsMetricDefinition } from "../../metrics/customMetricDefinition";
import { gameMetricId, getMetricValue, isRelatedMetric } from "../../metrics/metricAccessor";
import { getCompTermLabel } from "../../data/competitionTerms";
import { isYesNoLevels } from "../../metrics/yesNo";
import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../../types/data";
import { parseNumericInput } from "../../utils/numericInput";

export interface LogMetricRowProps {
  tracked: TrackedMetric;
  healthEntry: HealthEntry;
  performanceEntry: PerformanceEntry;
  competitionEntry: CompetitionEntry;
  summary: HealthSummary;
  // A related metric's game side; `summary` is then its practice side.
  gameSummary?: HealthSummary;
  summaryCell: string;
  competitionTerm: string;
  // Scalar write for every metric type (already date-bound by the parent).
  setValue: (value: number | string | undefined) => void;
  // A related metric's game reading, date-bound like setValue.
  setGameValue: (value: number | string | undefined) => void;
  // Availability tree write - the one non-scalar health widget - date-bound.
  setAvailability: (next: HealthEntry["availability"]) => void;
}

// One row dispatcher for every metric type. Reads the value through the
// accessor, resolves the widget by metric identity/primitive, and renders the
// shared MetricInputRow body. Health-only widgets (hydration color scale,
// availability tree) are keyed on metric id. Built-in ordinals always render
// as scale cards; only custom ordinals choose radio vs scale cards.
export function LogMetricRow(props: LogMetricRowProps) {
  const { tracked, summary, summaryCell, competitionTerm, setValue, setGameValue, setAvailability } = props;

  if (!metricRendersRow(tracked)) return null;

  const entry =
    tracked.type === "health"
      ? props.healthEntry
      : tracked.type === "performance"
        ? props.performanceEntry
        : props.competitionEntry;
  const metric =
    tracked.builtInDef ?? customAsMetricDefinition(tracked.customDef!, tracked.type);
  const detailHref = `/${tracked.type}/${tracked.id}`;
  const value = getMetricValue(tracked, entry);
  const numberValue = typeof value === "number" && Number.isFinite(value) ? value : undefined;

  // First cell: health shows its sparkline + 7-day average; perf/comp show the
  // pre-formatted summaryCell string with no sparkline, except a related
  // metric, which shows a sparkline + average per side. The two per-type looks
  // are intentionally preserved as-is - unifying their semantics is a separate,
  // deferred design decision.
  const firstCell: HealthSummary =
    tracked.type === "health" ? summary : { avgLabel: summaryCell };

  if (tracked.type === "health" && tracked.id === "hydration") {
    return (
      <MetricInputRow
        {...firstCell}
        metric={metric}
        inputType="colorScale"
        value={numberValue}
        onChange={(level) => setValue(level)}
        detailHref={detailHref}
      />
    );
  }
  if (tracked.type === "health" && tracked.id === "availability") {
    return (
      <MetricInputRow
        {...summary}
        gameSummary={props.gameSummary}
        metric={metric}
        inputType="tree"
        competitionTerm={competitionTerm}
        value={props.healthEntry.availability}
        onChange={(next) => setAvailability(next)}
        detailHref={detailHref}
      />
    );
  }

  if (tracked.builtInDef?.inputType === "ordinal" && tracked.builtInDef.levels) {
    return (
      <MetricInputRow
        {...firstCell}
        metric={metric}
        inputType="ordinal"
        levels={tracked.builtInDef.levels}
        value={numberValue}
        onChange={(next) => setValue(next)}
        detailHref={detailHref}
      />
    );
  }
  if (tracked.customDef?.primitive === "ordinal" && tracked.customDef.levels) {
    const levels = tracked.customDef.levels;
    return (
      <MetricInputRow
        {...firstCell}
        metric={metric}
        inputType={isYesNoLevels(levels) ? "radio" : "ordinal"}
        levels={levels}
        value={numberValue}
        onChange={(next: number) => setValue(next)}
        detailHref={detailHref}
      />
    );
  }

  const asInputText = (v: number | string | undefined) =>
    typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" ? v : "";
  const parsedThen = (save: (v: number | undefined) => void) => (raw: string) => {
    const next = parseNumericInput(raw);
    if (next === null) return;
    save(next);
  };

  if (isRelatedMetric(tracked.id) && metric.inputType === "numeric") {
    return (
      <MetricInputRow
        {...summary}
        metric={metric}
        inputType="pairedNumeric"
        gameSummary={props.gameSummary}
        gameLabel={getCompTermLabel(competitionTerm)}
        value={asInputText(value)}
        gameValue={asInputText(getMetricValue({ ...tracked, id: gameMetricId(tracked.id) }, entry))}
        onChange={parsedThen(setValue)}
        onGameChange={parsedThen(setGameValue)}
        detailHref={detailHref}
      />
    );
  }

  return (
    <MetricInputRow
      {...firstCell}
      metric={metric}
      inputType="numeric"
      value={asInputText(value)}
      onChange={parsedThen(setValue)}
      detailHref={detailHref}
      allowNegative={(tracked.customDef?.yBottomRaw ?? 0) < 0}
    />
  );
}
