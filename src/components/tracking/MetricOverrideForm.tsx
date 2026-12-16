import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  useMetricOverrides,
  type MetricOverridePatch,
} from "../../contexts/MetricOverridesContext";
import { useUser } from "../../contexts/UserContext";
import {
  capitalizeAthleteType,
  capitalizeGender,
  lookupGoalLine,
} from "../../charts/chartSeries";
import {
  chartKindOf,
  getBaseMetricChartConfig,
  type ChartKind,
} from "../../charts/metricChartConfig";
import {
  HERO_NAME_MAX,
  parseAxisPair,
  parseHeroGoal,
  parseOptionalNumber,
} from "../../charts/previewSeries";
import { getCompTermLabel, getCompTermPlural } from "../../data/competitionTerms";
import { goalDeterminationText, resolveGoalText } from "../../data/metricGoals";
import { If } from "../common/If";
import { TextField } from "../form/TextField";
import { ScheduleField } from "../form/ScheduleField";
import { TimeInput } from "../logs/TimeInput";
import { MetricChartPreview } from "./MetricChartPreview";
import { ChartTypeField } from "./ChartTypeField";
import { resolveTimeLayout } from "../../utils/timeValue";
import {
  resolveSchedule,
  schedulesEqual,
  type MetricSchedule,
} from "../../types/metricSchedule";
import type { MetricDefinition } from "../../metrics/types";
import fields from "../form/fields.module.css";
import { CoachCard } from "../../onboarding/CoachCard";
import css from "./CustomMetricForm.module.css";

interface MetricOverrideFormProps {
  metric: MetricDefinition;
}

interface OverrideFieldProps {
  metric: MetricDefinition;
  isTime: boolean;
  // The field id (number branch); the time label derives its id as
  // `${id}-label`.
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  // Current effective value shown as placeholder when the field is blank
  // (the base config bound the user is overriding). Omitted for the
  // always-prefilled Goal field.
  placeholderValue?: number;
  // Time branch only: seconds precision for the TimeInput, so the override
  // fields match the precision the logs and charts use for the metric.
  secondsDecimals?: number;
  // Time branch only: notified when the in-progress entry's validity flips.
  onErrorChange?: (hasError: boolean) => void;
  // IDs of the text that describes the field, linked to the input with
  // aria-describedby.
  describedBy?: string;
  // The field's data-tour id, for the guided tours (see onboarding/tourSteps).
  tourTarget?: string;
}

// One labelled editable field for the override form. Time metrics render
// the multi-field TimeInput; everything else renders a plain number
// TextField. Extracted so the Goal / Y-axis-top / Y-axis-bottom trio
// stays in sync instead of being three copy-pasted branches.
function OverrideField({
  metric,
  isTime,
  id,
  label,
  value,
  onChange,
  placeholderValue,
  secondsDecimals,
  onErrorChange,
  describedBy,
  tourTarget,
}: OverrideFieldProps) {
  if (isTime) {
    const labelId = `${id}-label`;
    return (
      <div className={fields.fieldWrap} data-tour={tourTarget}>
        <label className={fields.fieldLabel} id={labelId}>
          {label}
        </label>
        <TimeInput
          metric={metric}
          value={value}
          onChange={onChange}
          labelledBy={labelId}
          placeholderValue={placeholderValue}
          secondsDecimals={secondsDecimals}
          onErrorChange={onErrorChange}
          labelPrefix={label}
          describedBy={describedBy}
        />
      </div>
    );
  }
  return (
    <TextField
      id={id}
      label={label}
      type="number"
      inputMode="decimal"
      step="any"
      value={value}
      placeholder={placeholderValue !== undefined ? String(placeholderValue) : undefined}
      describedBy={describedBy}
      onChange={(e) => onChange(e.target.value)}
      tourTarget={tourTarget}
    />
  );
}

// Edit form for a built-in metric: the goal, schedule, and chart y-axis
// bounds are editable. Name and Unit are locked (read-only).
export function MetricOverrideForm({ metric }: MetricOverrideFormProps) {
  const navigate = useNavigate();
  const { getOverride, saveOverride } = useMetricOverrides();
  const { loadState } = useUser();
  const profile = loadState.status === "loaded" ? loadState.profile : null;

  const existing = getOverride(metric.id);
  const base = getBaseMetricChartConfig(metric.id);
  const isTime = resolveTimeLayout(metric) !== null;
  const profileKey = profile
    ? `${capitalizeGender(profile.gender)}/${capitalizeAthleteType(
        profile.athleteType,
      )}`
    : "";
  // Pass the user's competition term so the Availability recommended-goal
  // copy reads "practices and matches/meets/..." instead of always
  // falling back to "games" (mirrors the MetricDetail call site).
  const compTermPlural = getCompTermPlural(profile?.competitionTerm ?? "");
  const goalText = resolveGoalText(metric.id, profileKey, compTermPlural);
  // One template for every metric (DGT-48) - the metric name and the
  // athlete type are the only substitutions. Needs a loaded profile
  // for the athlete type, so it stays null until the profile resolves.
  const determinationText = profile
    ? goalDeterminationText(
        capitalizeAthleteType(profile.athleteType),
        metric.name,
      )
    : null;
  // The Goal field is described by the recommended goal, which sits
  // further down the form, so a screen reader reads it when the user
  // reaches Goal.
  const recommendedGoalId = "mo-recommended-goal";

  // Initial values. Goal is required, so it always shows the current
  // effective goal (override > profile-keyed > static default). Y-axis
  // fields are *optional* overrides: when there is no axis override
  // they start blank, and the base config's value renders as a
  // placeholder. Clearing them later removes the override.
  const [goalRaw, setGoalRaw] = useState<string>(() => {
    const effective =
      existing?.goalRaw ?? lookupGoalLine(metric.id, profileKey);
    return effective === undefined ? "" : String(effective);
  });
  const [yTopRaw, setYTopRaw] = useState<string>(
    existing?.yTopRaw !== undefined ? String(existing.yTopRaw) : "",
  );
  const [yBottomRaw, setYBottomRaw] = useState<string>(
    existing?.yBottomRaw !== undefined ? String(existing.yBottomRaw) : "",
  );
  // Hero goals mean nothing on a scale or Y/N metric.
  const allowsHero = metric.inputType === "numeric";
  const [heroName, setHeroName] = useState<string>(existing?.heroName ?? "");
  const [heroGoalRaw, setHeroGoalRaw] = useState<string>(
    existing?.heroGoalRaw !== undefined ? String(existing.heroGoalRaw) : "",
  );
  // Effective schedule: the user's override, else the metric's built-in
  // default, else irregular. Edited locally; on save we only persist an
  // override when it differs from the built-in default (otherwise clear).
  const [schedule, setSchedule] = useState<MetricSchedule>(() =>
    resolveSchedule(metric.schedule, existing?.schedule),
  );
  const defaultKind: ChartKind = chartKindOf(base);
  const [chartKind, setChartKind] = useState<ChartKind>(
    existing?.chartType ?? defaultKind,
  );
  const [error, setError] = useState<string | null>(null);
  // Per-field flag for TimeInputs holding an in-progress invalid entry.
  // Those entries never propagate to goalRaw/yTopRaw/yBottomRaw, so
  // without this the form would save the last-committed (stale) value
  // while the user sees a different, error-flagged entry.
  const [timeFieldErrors, setTimeFieldErrors] = useState<
    Record<string, boolean>
  >({});
  const setTimeFieldError = (id: string, hasError: boolean) =>
    setTimeFieldErrors((prev) => ({ ...prev, [id]: hasError }));

  // Chart preview. Sample data comes from the metric's own generator, so
  // the axis changes how it's drawn, not the values. The y-axis is:
  // - the built-in axis when both fields are blank (Save then removes the
  //   override);
  // - the typed pair when it's complete and keeps the base orientation;
  // - otherwise the metric's current axis (the saved override, or the
  //   built-in axis), while the user is part-way through an edit.
  // A time field with an invalid entry counts as an incomplete edit, so
  // the preview never shows the last valid value next to an error.
  const axisTimeError = timeFieldErrors["mo-ytop"] || timeFieldErrors["mo-ybot"];
  const bothAxisBlank =
    !axisTimeError && yTopRaw.trim() === "" && yBottomRaw.trim() === "";
  const savedAxis =
    existing?.yTopRaw !== undefined && existing.yBottomRaw !== undefined
      ? { top: existing.yTopRaw, bottom: existing.yBottomRaw }
      : { top: base.yTopRaw, bottom: base.yBottomRaw };
  const typedAxis = axisTimeError
    ? undefined
    : parseAxisPair(yTopRaw, yBottomRaw, base.yTopRaw > base.yBottomRaw);
  const previewAxis = bothAxisBlank
    ? { top: base.yTopRaw, bottom: base.yBottomRaw }
    : (typedAxis ?? savedAxis);
  const previewGoal = timeFieldErrors["mo-goal"]
    ? undefined
    : parseOptionalNumber(goalRaw);
  const previewConfig = {
    ...base,
    yTopRaw: previewAxis.top,
    yBottomRaw: previewAxis.bottom,
    chartType: chartKind,
    heroName,
    heroGoalRaw: timeFieldErrors["mo-hero-goal"]
      ? undefined
      : parseOptionalNumber(heroGoalRaw),
  };

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (Object.values(timeFieldErrors).some(Boolean)) {
      setError("Please fix the highlighted time fields before saving.");
      return;
    }
    if (goalRaw.trim() === "") {
      setError("Goal is required.");
      return;
    }
    const goal = Number(goalRaw);
    if (!Number.isFinite(goal)) {
      setError("Goal must be a number.");
      return;
    }
    // Range check: values must fit the metric's built-in data range when
    // the definition declares both bounds.
    const outsideRange = (v: number) =>
      metric.min !== undefined &&
      metric.max !== undefined &&
      (v < metric.min || v > metric.max);
    if (outsideRange(goal)) {
      setError(`Goal must be between ${metric.min} and ${metric.max}.`);
      return;
    }

    // Y-axis is an all-or-nothing pair: both blank means no axis
    // override, both filled means a complete pair to validate. One of
    // two blank is ambiguous and rejected.
    const topBlank = yTopRaw.trim() === "";
    const bottomBlank = yBottomRaw.trim() === "";
    if (topBlank !== bottomBlank) {
      setError("Set both y-axis fields or leave both blank.");
      return;
    }

    const patch: MetricOverridePatch = { goalRaw: goal };

    if (!topBlank && !bottomBlank) {
      const top = Number(yTopRaw);
      const bottom = Number(yBottomRaw);
      if (!Number.isFinite(top) || !Number.isFinite(bottom)) {
        setError("Y-axis top and y-axis bottom must be numbers.");
        return;
      }
      // The override must keep the base config's axis orientation. Most
      // metrics ascend (top > bottom); an inverted metric (hydration)
      // descends (top < bottom).
      const baseAscending = base.yTopRaw > base.yBottomRaw;
      if (baseAscending && top <= bottom) {
        setError("Y-axis top must be greater than y-axis bottom.");
        return;
      }
      if (!baseAscending && top >= bottom) {
        setError("Y-axis top must be less than y-axis bottom.");
        return;
      }
      patch.yTopRaw = top;
      patch.yBottomRaw = bottom;
    } else {
      // Both blank — clear any prior axis override so the stored doc
      // stops shadowing the base config.
      if (existing?.yTopRaw !== undefined) patch.yTopRaw = null;
      if (existing?.yBottomRaw !== undefined) patch.yBottomRaw = null;
    }

    if (allowsHero) {
      let hero: ReturnType<typeof parseHeroGoal>;
      try {
        hero = parseHeroGoal(heroName, heroGoalRaw);
      } catch (err) {
        setError((err as Error).message);
        return;
      }
      if (hero && outsideRange(hero.heroGoalRaw)) {
        setError(`Hero goal must be between ${metric.min} and ${metric.max}.`);
        return;
      }
      if (hero) {
        patch.heroName = hero.heroName;
        patch.heroGoalRaw = hero.heroGoalRaw;
      } else {
        if (existing?.heroName !== undefined) patch.heroName = null;
        if (existing?.heroGoalRaw !== undefined) patch.heroGoalRaw = null;
      }
    }

    // Schedule: only override when it differs from the metric's built-in
    // default. Matching the default clears any prior override (so the
    // metric tracks future default changes) rather than pinning it.
    if (schedulesEqual(schedule, resolveSchedule(metric.schedule))) {
      if (existing?.schedule !== undefined) patch.schedule = null;
    } else {
      patch.schedule = schedule;
    }

    // Like the schedule: the default is stored as no override.
    if (chartKind === defaultKind) {
      if (existing?.chartType !== undefined) patch.chartType = null;
    } else {
      patch.chartType = chartKind;
    }

    try {
      await saveOverride(metric.id, patch);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to save metric override", err);
      setError("Couldn't save your changes. Please try again.");
      return;
    }
    navigate("/setup/tracking");
  }

  return (
    <>
      <div className={css.coachArea}>
        <CoachCard screen="editMetric" />
      </div>
      <form className={css.form} onSubmit={handleSubmit} noValidate>
        <TextField
          id="mo-name"
          label="Name"
          value={metric.name}
          locked
          tourTarget="form-name"
        />
        {/* Goal sits right after Name so the athlete sees it's theirs to
            set. The guidance that explains the goal is above the y-axis
            fields; the recommended goal describes the field. */}
        <OverrideField
          metric={metric}
          isTime={isTime}
          id="mo-goal"
          label="Goal"
          value={goalRaw}
          onChange={setGoalRaw}
          secondsDecimals={base.avgDecimals ?? 2}
          onErrorChange={(hasError) => setTimeFieldError("mo-goal", hasError)}
          describedBy={goalText !== null ? recommendedGoalId : undefined}
          tourTarget="form-goal"
        />
        <If condition={allowsHero}>
          <TextField
            id="mo-hero"
            label="Hero (optional)"
            value={heroName}
            maxLength={HERO_NAME_MAX}
            onChange={(e) => setHeroName(e.target.value)}
          />
          <OverrideField
            metric={metric}
            isTime={isTime}
            id="mo-hero-goal"
            label="Hero goal (optional)"
            value={heroGoalRaw}
            onChange={setHeroGoalRaw}
            secondsDecimals={base.avgDecimals ?? 2}
            onErrorChange={(hasError) => setTimeFieldError("mo-hero-goal", hasError)}
          />
        </If>
        <TextField
          id="mo-unit"
          label="Unit"
          value={metric.displayUnit ?? metric.unit}
          locked
          tourTarget="form-unit"
        />

        <ScheduleField
          idPrefix="mo-schedule"
          value={schedule}
          onChange={setSchedule}
        />

        <If condition={existing !== undefined}>
          <p className={css.hint}>This metric has been customized.</p>
        </If>
        {/* Goal-determination guidance: one template for every metric,
            with the athlete type and metric name filled in. Hidden until
            the profile loads (the athlete type comes from it). */}
        <If condition={determinationText !== null}>
          <p className={css.hint}>{determinationText}</p>
        </If>
        <If condition={goalText !== null}>
          <p id={recommendedGoalId} className={css.hint}>
            Recommended goal: {goalText}.
          </p>
        </If>

        {/* Yes/No bars go up or down from a fixed center line, so an axis range would do nothing. */}
        <If condition={!base.isYesNo}>
          <div className={css.row} data-tour="form-yaxis">
            <OverrideField
              metric={metric}
              isTime={isTime}
              id="mo-ytop"
              label="Y-axis top (optional)"
              value={yTopRaw}
              onChange={setYTopRaw}
              placeholderValue={base.yTopRaw}
              secondsDecimals={base.avgDecimals ?? 2}
              onErrorChange={(hasError) => setTimeFieldError("mo-ytop", hasError)}
            />
            <OverrideField
              metric={metric}
              isTime={isTime}
              id="mo-ybot"
              label="Y-axis bottom (optional)"
              value={yBottomRaw}
              onChange={setYBottomRaw}
              placeholderValue={base.yBottomRaw}
              secondsDecimals={base.avgDecimals ?? 2}
              onErrorChange={(hasError) => setTimeFieldError("mo-ybot", hasError)}
            />
          </div>
        </If>

        <ChartTypeField
          name="mo-chart-type"
          value={chartKind}
          onChange={setChartKind}
        />

        <MetricChartPreview
          metricId={metric.id}
          name={metric.name}
          config={previewConfig}
          random={base.random}
          goal={previewGoal}
          gameLabel={getCompTermLabel(profile?.competitionTerm ?? "")}
          goalRange={
            metric.min !== undefined && metric.max !== undefined
              ? { min: metric.min, max: metric.max }
              : undefined
          }
        />

        {error && <p className={css.error}>{error}</p>}

        <div className={css.actions} data-tour="form-actions">
          <button
            type="button"
            className={css.secondary}
            onClick={() => navigate("/setup/tracking")}
          >
            Cancel
          </button>
          <button type="submit" className={css.primary}>
            Save
          </button>
        </div>
      </form>
    </>
  );
}
