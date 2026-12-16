import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import clsx from "clsx";
import { Link } from "react-router-dom";
import type { MetricDefinition } from "../../metrics/types";
import { AvailabilityTree } from "./AvailabilityTree";
import { NumericInput } from "./NumericInput";
import { TimeInput } from "./TimeInput";
import { timeSecondsDecimals } from "./timeMetrics";
import { resolveTimeLayout } from "../../utils/timeValue";
import type { HealthEntry } from "../../types/data";
import type { CustomMetricLevel } from "../../types/customMetrics";
import { ScaleCards } from "./ScaleCards";
import { ScaleDropdown } from "./ScaleDropdown";
import { LevelRadioGroup } from "./LevelRadioGroup";
import { resolveScaleColors } from "../../data/scaleColors";
import { MoodFace } from "../../icons/MoodFace";
import { If } from "../common/If";
import { MetricSparkline } from "../../charts/MetricSparkline";
import { gameMetricId } from "../../metrics/metricAccessor";
import { getCompTermLabel } from "../../data/competitionTerms";
import common from "../common.module.css";
import css from "./MetricInputRow.module.css";

interface BaseProps {
  metric: MetricDefinition;
  // Average label rendered in the leftmost cell. Optional - the parent
  // computes this from history; absence renders an em-dash.
  avgLabel?: string;
  // Detail link target (e.g., "/health/hydration").
  detailHref?: string;
  // Optional 7-day summary shown in the leftmost cell (Health entry page): a
  // mini bar sparkline (goal-colored via `sparklineGoal`) above the average.
  sparklineData?: Array<{ date: string; value: number | null }>;
  sparklineGoal?: number;
}

type Summary = Pick<BaseProps, "avgLabel" | "sparklineData" | "sparklineGoal">;

export interface NumericMetricInputRowProps extends BaseProps {
  inputType: "numeric";
  value: string;
  onChange: (next: string) => void;
  // Forwarded to NumericInput. Set when the metric's y-axis range
  // goes below 0 (custom metrics with `yBottomRaw < 0`).
  allowNegative?: boolean;
}

export interface PairedNumericMetricInputRowProps extends BaseProps {
  inputType: "pairedNumeric";
  gameLabel: string;
  // The base summary props are the practice side's.
  gameSummary?: Summary;
  value: string;
  gameValue: string;
  onChange: (next: string) => void;
  onGameChange: (next: string) => void;
}

export interface ColorScaleMetricInputRowProps extends BaseProps {
  inputType: "colorScale";
  value: number | undefined;
  onChange: (next: number) => void;
}

export interface TreeMetricInputRowProps extends BaseProps {
  inputType: "tree";
  competitionTerm: string;
  // The base summary props are the practice side's.
  gameSummary?: Summary;
  value: HealthEntry["availability"];
  onChange: (next: HealthEntry["availability"]) => void;
}

export interface OrdinalMetricInputRowProps extends BaseProps {
  inputType: "ordinal";
  levels: CustomMetricLevel[];
  value: number | undefined;
  onChange: (next: number) => void;
}

export interface RadioMetricInputRowProps extends BaseProps {
  // Plain radio group (e.g. Yes/No metrics) rather than the scale-card picker.
  inputType: "radio";
  levels: CustomMetricLevel[];
  value: number | undefined;
  onChange: (next: number) => void;
}

export type MetricInputRowProps =
  | NumericMetricInputRowProps
  | PairedNumericMetricInputRowProps
  | ColorScaleMetricInputRowProps
  | TreeMetricInputRowProps
  | OrdinalMetricInputRowProps
  | RadioMetricInputRowProps;

type Side = "practice" | "game";

// A practice/game row shows one summary per side.
function pairedSummaries(props: MetricInputRowProps) {
  if (props.inputType !== "pairedNumeric" && props.inputType !== "tree") return undefined;
  const gameLabel = props.inputType === "tree" ? getCompTermLabel(props.competitionTerm) : props.gameLabel;
  const lead = props.inputType === "tree" ? "goal met" : "average";
  const { avgLabel, sparklineData, sparklineGoal } = props;
  return [
    { key: "practice" as Side, summary: { avgLabel, sparklineData, sparklineGoal }, hiddenLead: `Practice ${lead}: ` },
    { key: "game" as Side, summary: props.gameSummary ?? {}, hiddenLead: `${gameLabel} ${lead}: ` },
  ];
}

// Where each side's input sits within the row, so its summary can sit level
// with it however the questions beside it wrap.
function useSideAnchors(rowRef: RefObject<HTMLTableRowElement | null>, enabled: boolean) {
  const [anchors, setAnchors] = useState<Partial<Record<Side, CSSProperties>>>({});
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!enabled || !row) return;
    const measure = () => {
      const cellTop = row.cells[0].getBoundingClientRect().top;
      const next: Partial<Record<Side, CSSProperties>> = {};
      for (const el of row.querySelectorAll<HTMLElement>("[data-side-anchor]")) {
        const r = el.getBoundingClientRect();
        next[el.dataset.sideAnchor as Side] = { top: r.top - cellTop, height: r.height };
      }
      setAnchors(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [rowRef, enabled]);
  return anchors;
}

// Single row for a tracked health metric. Switches on props.inputType (the
// discriminated-union tag), not metric.inputType.
export function MetricInputRow(props: MetricInputRowProps) {
  const { metric, avgLabel, detailHref, sparklineData, sparklineGoal } = props;
  const nameId = useId();
  const rowRef = useRef<HTMLTableRowElement>(null);
  const sideSummaries = pairedSummaries(props);
  const anchors = useSideAnchors(rowRef, sideSummaries !== undefined);
  const renderSummary = (summary: Summary, hiddenLead?: string) => (
    <>
      <If condition={summary.sparklineData !== undefined}>
        <MetricSparkline metricId={metric.id} data={summary.sparklineData!} goalRaw={summary.sparklineGoal} />
      </If>
      <span className={css.avgValue}>
        <If condition={hiddenLead !== undefined}>
          <span className={common.visuallyHidden}>{hiddenLead}</span>
        </If>
        {summary.avgLabel ?? "—"}
      </span>
    </>
  );
  // Hydration (colorScale) renders through ScaleCards with synthetic 1..max
  // levels; the numeric labels double as the card text and drive the default
  // "<i+1> of <n>" aria-label.
  const hydrationLevels = useMemo<CustomMetricLevel[]>(
    () =>
      Array.from({ length: metric.max ?? 8 }, (_, i) => ({
        label: String(i + 1),
        value: i + 1,
      })),
    [metric.max],
  );
  return (
    // Every row carries the guided tour's hooks. Closed sections don't render
    // their rows, so the tour finds the first row of the first open section.
    // The "Recent Average" hook goes only on cells that show an average and a
    // sparkline; other rows show a total or today's value there.
    <tr ref={rowRef} className={css.metricInputRow} data-metric-row={metric.id}>
      <td
        className={clsx(sideSummaries && css.pairedSummaryCell)}
        data-tour={sparklineData !== undefined ? "log-avg" : undefined}
      >
        {sideSummaries ? (
          sideSummaries.map((side) => (
            <div
              key={side.key}
              className={clsx(css.trackCell, css.pairedTrack)}
              style={anchors[side.key]}
            >
              {renderSummary(side.summary, side.hiddenLead)}
            </div>
          ))
        ) : (
          <div className={css.trackCell}>{renderSummary({ avgLabel, sparklineData, sparklineGoal })}</div>
        )}
      </td>
      <td id={nameId} className={css.metricName} data-tour="log-metric-name">
        {detailHref ? (
          <Link to={detailHref} className={css.metricLink}>
            {metric.name}
          </Link>
        ) : (
          metric.name
        )}
      </td>
      <td data-tour="log-record">
        {props.inputType === "numeric" &&
          (resolveTimeLayout(metric) ? (
            <TimeInput
              metric={metric}
              value={props.value}
              onChange={props.onChange}
              labelledBy={nameId}
              secondsDecimals={timeSecondsDecimals(metric.id)}
            />
          ) : (
            <NumericInput
              metric={metric}
              value={props.value}
              onChange={props.onChange}
              labelledBy={nameId}
              allowNegative={props.allowNegative}
            />
          ))}
        {props.inputType === "pairedNumeric" && (
          <div className={css.pairedInputs}>
            {[
              { key: "practice", label: "Practice", id: metric.id, value: props.value, onChange: props.onChange },
              { key: "game", label: props.gameLabel, id: gameMetricId(metric.id), value: props.gameValue, onChange: props.onGameChange },
            ].map((side) => (
              <div key={side.key} className={css.pairedSide}>
                <span id={`${nameId}-${side.key}`} className={css.pairedLabel}>
                  {side.label}
                </span>
                <div data-side-anchor={side.key}>
                  <NumericInput
                    metric={{ ...metric, id: side.id, hint: undefined }}
                    value={side.value}
                    onChange={side.onChange}
                    labelledBy={`${nameId} ${nameId}-${side.key}`}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        {props.inputType === "colorScale" && (
          <ScaleCards
            levels={hydrationLevels}
            colors={resolveScaleColors({ metricId: metric.id, levels: hydrationLevels })}
            value={props.value}
            onChange={props.onChange}
            labelledBy={nameId}
            ariaLabelFormat={(i, n) => `${i + 1} of ${n}`}
          />
        )}
        {props.inputType === "tree" && (
          <AvailabilityTree
            competitionTerm={props.competitionTerm}
            value={props.value}
            onChange={props.onChange}
            labelledBy={nameId}
          />
        )}
        {props.inputType === "ordinal" &&
          (metric.scaleDisplay === "dropdown" ? (
            <ScaleDropdown
              levels={props.levels}
              value={props.value}
              onChange={props.onChange}
              label={metric.name}
            />
          ) : (
            <ScaleCards
              levels={props.levels}
              colors={resolveScaleColors({ metricId: metric.id, levels: props.levels })}
              value={props.value}
              onChange={props.onChange}
              labelledBy={nameId}
              // Mood shows an outline face icon per card; the level word is the
              // card's accessible name (the icon itself is decorative).
              renderLabel={
                metric.id === "mood"
                  ? (level) => <MoodFace value={level.value ?? 3} />
                  : undefined
              }
              ariaLabelFormat={
                metric.id === "mood" ? (_i, _n, level) => level.label : undefined
              }
            />
          ))}
        {props.inputType === "radio" && (
          <LevelRadioGroup
            levels={props.levels}
            value={props.value}
            onChange={props.onChange}
            labelledBy={nameId}
          />
        )}
      </td>
    </tr>
  );
}
