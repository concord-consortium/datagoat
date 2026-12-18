import { useMemo, useState, type FormEvent } from "react";
import clsx from "clsx";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useCustomMetrics } from "../../contexts/CustomMetricsContext";
import { useData } from "../../contexts/DataContext";
import { useUser } from "../../contexts/UserContext";
import { hasEntriesForMetric } from "../../utils/customMetricEntries";
import { normalizeTimeUnit } from "../../utils/timeValue";
import {
  normalizeMetricName,
  suggestUniqueName,
} from "../../utils/metricNameValidation";
import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { COMPETITION_METRICS } from "../../metrics/competitionMetrics";
import { PERFORMANCE_METRICS } from "../../metrics/performanceMetrics";
import {
  ADDABLE_COMPETITION,
  ADDABLE_HEALTH,
  ADDABLE_PERFORMANCE,
} from "../../metrics/addableMetrics";
import { YN_LEVELS } from "../../metrics/yesNo";
import {
  METRIC_CATEGORY_LABELS,
  METRIC_CATEGORY_ORDER,
} from "../../metrics/category";
import { useMetricOverrides } from "../../contexts/MetricOverridesContext";
import { MetricOverrideForm } from "./MetricOverrideForm";
import { MetricChartPreview } from "./MetricChartPreview";
import {
  customDefToChartConfig,
  type ChartKind,
} from "../../charts/metricChartConfig";
import { ChartTypeField } from "./ChartTypeField";
import {
  HERO_NAME_MAX,
  parseAxisPair,
  parseHeroGoal,
  parseOptionalNumber,
  previewRandomForCustomNumeric,
} from "../../charts/previewSeries";
import { TextField } from "../form/TextField";
import { SelectField } from "../form/SelectField";
import { ScheduleField } from "../form/ScheduleField";
import radioCss from "../form/RadioGroup.module.css";
import { CustomMetricLevelsEditor } from "./CustomMetricLevelsEditor";
import { If } from "../common/If";
import { resolveSchedule, type MetricSchedule } from "../../types/metricSchedule";
import { logError } from "../../utils/logError";
import type {
  CustomMetricDef,
  CustomMetricInputType,
  CustomMetricLevel,
} from "../../types/customMetrics";
import fields from "../form/fields.module.css";
import { CoachCard } from "../../onboarding/CoachCard";
import css from "./CustomMetricForm.module.css";
import LockIcon from "@/icons/lock.svg?react";

const NAME_MAX = 128;

type AuthorableCustomMetricType = "health" | "performance" | "competition";

type TopLevelKind = "numeric" | "categorical" | "yn";

function deriveLevelRangeDisplay(
  levels: CustomMetricLevel[],
): { top: string; bottom: string } {
  const values = levels
    .map((l) => l.value)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (values.length === 0) {
    return { top: "", bottom: "" };
  }
  return {
    top: String(Math.max(...values)),
    bottom: String(Math.min(...values)),
  };
}

function sameLevelValues(
  a: CustomMetricLevel[] | undefined,
  b: CustomMetricLevel[] | undefined,
): boolean {
  const sortedFiniteValues = (lvls: CustomMetricLevel[] | undefined): number[] =>
    (lvls ?? [])
      .map((l) => l.value)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v))
      .sort((x, y) => x - y);
  const ax = sortedFiniteValues(a);
  const bx = sortedFiniteValues(b);
  if (ax.length !== bx.length) return false;
  return ax.every((v, i) => v === bx[i]);
}

function inferTopLevel(def: CustomMetricDef): TopLevelKind {
  if (def.primitive === "numeric") return "numeric";
  const lvls = def.levels;
  if (
    lvls &&
    lvls.length === 2 &&
    lvls[0].label === "No" &&
    lvls[0].value === 0 &&
    lvls[1].label === "Yes" &&
    lvls[1].value === 1
  ) {
    return "yn";
  }
  return "categorical";
}

function buildPayload(
  draft: DraftState,
  trimmedName: string,
  trimmedRef: string,
  type: AuthorableCustomMetricType,
): Omit<CustomMetricDef, "id" | "ownerId" | "createdAt" | "updatedAt"> {
  // A blank field is never read as 0. Number("") is 0, so check first.
  if (draft.avgDecimals.trim() === "") {
    throw new Error("Decimals is required.");
  }
  const avgDecimals = Number(draft.avgDecimals);
  if (
    !Number.isInteger(avgDecimals) ||
    avgDecimals < 0 ||
    avgDecimals > 100
  ) {
    throw new Error("Decimals must be an integer between 0 and 100.");
  }

  if (draft.topLevel === "numeric") {
    if (draft.goalRaw.trim() === "") {
      throw new Error("Goal is required.");
    }
    const goalRaw = Number(draft.goalRaw);
    const yTopRaw = Number(draft.yTopRaw);
    const yBottomRaw = Number(draft.yBottomRaw);
    if ([goalRaw, yTopRaw, yBottomRaw].some((v) => !Number.isFinite(v))) {
      throw new Error("Goal, y-axis top, and y-axis bottom must be finite.");
    }
    if (yBottomRaw >= yTopRaw) {
      throw new Error("Y-axis top must be greater than y-axis bottom.");
    }
    const hero = parseHeroGoal(draft.heroName, draft.heroGoalRaw);
    // Time is a numeric sub-format: its unit comes from the canonical
    // hr/min/sec select (not the free-form Unit field, which is disabled
    // for time), and it additionally carries timePrecision.
    const isTime = draft.numericFormat === "time";
    const resolvedUnit = isTime ? draft.timeUnit : draft.unit.trim();
    return {
      name: trimmedName,
      metricType: type,
      primitive: "numeric",
      inputType: "numeric",
      unit: resolvedUnit,
      ...(isTime ? { timePrecision: draft.timePrecision } : {}),
      goalRaw,
      ...(hero ?? {}),
      yTopRaw,
      yBottomRaw,
      avgDecimals,
      referenceUrl: trimmedRef,
      chartType: draft.chartType,
    };
  }

  // Categorical / Y/N share an ordinal shape.
  const levels = draft.topLevel === "yn" ? YN_LEVELS : draft.levels;
  if (levels.some((l) => !l.label.trim())) {
    throw new Error("Each level needs a label.");
  }
  if (levels.some((l) => l.value === undefined || !Number.isFinite(l.value))) {
    throw new Error("Each level needs a numeric value.");
  }
  if (levels.length < 2) {
    throw new Error("Scale metrics need at least two levels.");
  }
  const values = levels.map((l) => l.value as number);
  if (new Set(values).size !== values.length) {
    throw new Error("Level values must be unique.");
  }
  const yTopRaw = Math.max(...values);
  const yBottomRaw = Math.min(...values);

  return {
    name: trimmedName,
    metricType: type,
    unit: draft.unit.trim(),
    primitive: "ordinal",
    inputType: "radio",
    levels: levels.map((l) => {
      const out: CustomMetricLevel = { label: l.label.trim(), value: l.value };
      if (l.color) out.color = l.color;
      return out;
    }),
    avgDecimals,
    // For Y/N: goal is greyed and omitted. For Categorical: goal is editable
    // and required. A non-finite number (NaN, Infinity from `1e500`) is
    // rejected explicitly so it can't corrupt chart scaling/formatting
    // downstream.
    ...(draft.topLevel === "yn" ? {} : { goalRaw: parseCategoricalGoal(draft.goalRaw) }),
    // Display style is a Categorical-only choice; Y/N is always a radio pair.
    ...(draft.topLevel === "yn" ? {} : { scaleDisplay: draft.scaleDisplay }),
    yTopRaw,
    yBottomRaw,
    referenceUrl: trimmedRef,
    chartType: draft.chartType,
  };
}

function parseCategoricalGoal(raw: string): number {
  if (raw.trim() === "") {
    throw new Error("Goal is required.");
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    throw new Error("Goal must be a finite number.");
  }
  return n;
}

function isAuthorableType(t: string | undefined): t is AuthorableCustomMetricType {
  return t === "health" || t === "performance" || t === "competition";
}

// Map a stored unit to the canonical time-unit the <select> understands,
// defaulting to "min". Guards the draft seed against a non-canonical or
// corrupted stored unit (e.g. "hr/night", "kg") reaching the select as an
// invalid value, which would blank the control and warn.
function canonicalTimeUnit(unit: string | undefined): "hr" | "min" | "sec" {
  switch (normalizeTimeUnit(unit)) {
    case "h":
      return "hr";
    case "s":
      return "sec";
    default:
      return "min";
  }
}

// Seeds the preview's sample data for a metric that has no id yet.
const PREVIEW_NEW_ID = "preview-new";

// What the chart preview draws: the goal and y-axis typed so far, over
// sample data. Any y-axis pair parseAxisPair rejects falls back to the
// saved axis (edit) or 0-10 (create), never to a half-typed pair.
function buildCustomPreview(
  draft: DraftState,
  editing: CustomMetricDef | undefined,
  yRangeDisplay: { top: string; bottom: string },
  levels: CustomMetricLevel[],
) {
  const isNumeric = draft.topLevel === "numeric";
  const isTime = isNumeric && draft.numericFormat === "time";
  const axis = parseAxisPair(yRangeDisplay.top, yRangeDisplay.bottom, true) ??
    (editing
      ? { top: editing.yTopRaw, bottom: editing.yBottomRaw }
      : { top: 10, bottom: 0 });
  const config = customDefToChartConfig({
    id: editing?.id ?? PREVIEW_NEW_ID,
    ownerId: "",
    name: draft.name,
    // The preview doesn't use the category.
    metricType: draft.metricType ?? "health",
    primitive: isNumeric ? "numeric" : "ordinal",
    inputType: draft.inputType,
    unit: isTime ? draft.timeUnit : draft.unit.trim(),
    timePrecision: isTime ? draft.timePrecision : undefined,
    yTopRaw: axis.top,
    yBottomRaw: axis.bottom,
    heroName: isNumeric ? draft.heroName : undefined,
    heroGoalRaw: isNumeric ? parseOptionalNumber(draft.heroGoalRaw) : undefined,
    avgDecimals: parseOptionalNumber(draft.avgDecimals),
    levels: isNumeric ? undefined : levels,
    referenceUrl: "",
    chartType: draft.chartType,
    createdAt: 0,
    updatedAt: 0,
  });
  return {
    metricId: editing?.id ?? PREVIEW_NEW_ID,
    name: draft.name.trim() || "New Metric",
    config,
    // Numeric customs have no known typical range, so keep the sample
    // inside the axis. Time samples are not rounded here (see
    // previewRandomForCustomNumeric). Scale and Y/N sample their level
    // values.
    random: isNumeric
      ? previewRandomForCustomNumeric(
          config.yBottomRaw,
          config.yTopRaw,
          isTime ? undefined : (config.avgDecimals ?? 1),
        )
      : config.random,
    goal: draft.topLevel === "yn" ? undefined : parseOptionalNumber(draft.goalRaw),
  };
}

interface DraftState {
  // Fixed after creation; see metrics/category.ts. null only on a new
  // metric before the user picks one: there is no default category.
  metricType: AuthorableCustomMetricType | null;
  topLevel: TopLevelKind;
  name: string;
  inputType: CustomMetricInputType;
  unit: string;
  // Numeric sub-format. "time" reuses the numeric primitive/save path but
  // derives `unit` from `timeUnit` (rather than the free-form Unit field)
  // and adds `timePrecision` to the payload.
  numericFormat: "number" | "time";
  timeUnit: "hr" | "min" | "sec";
  timePrecision: "m" | "s";
  goalRaw: string;
  heroName: string;
  heroGoalRaw: string;
  yTopRaw: string;
  yBottomRaw: string;
  avgDecimals: string;
  referenceUrl: string;
  levels: CustomMetricLevel[];
  // Categorical-scale display style. Only read when topLevel === "categorical".
  scaleDisplay: "cards" | "dropdown";
  schedule: MetricSchedule;
  chartType: ChartKind;
}

// New-metric schedule default: Wellness (health) is daily, Performance is
// quarterly (4× yearly, the same shape the built-ins use for "Quarterly"),
// and Competition is irregular ("As needed").
function defaultScheduleForType(
  type: AuthorableCustomMetricType,
): MetricSchedule {
  switch (type) {
    case "health":
      return { period: "daily" };
    case "performance":
      return { period: "yearly", count: 4 };
    case "competition":
      return { period: "irregular" };
  }
}

// Schedule and metricType are omitted here: every construction site
// supplies them, so a literal here would be dead.
const EMPTY_DRAFT: Omit<DraftState, "schedule" | "metricType"> = {
  topLevel: "numeric",
  name: "",
  inputType: "numeric",
  unit: "",
  numericFormat: "number",
  timeUnit: "min",
  timePrecision: "s",
  goalRaw: "0",
  heroName: "",
  heroGoalRaw: "",
  yTopRaw: "10",
  yBottomRaw: "0",
  avgDecimals: "1",
  referenceUrl: "",
  chartType: "bar",
  levels: [],
  scaleDisplay: "cards",
};

// Outer gate. Resolves the route's :type and :metricId, waits for the
// first Firestore snapshot before deciding whether an edit URL points
// at a real metric, and only then mounts the inner body. The split
// matters because the body's useState(initialDraft) only fires once
// per mount — without the gate, deep-link/refresh on
// /add-metric/:type/:metricId would either Navigate away before
// metrics load (false negative) or initialize the form with an empty
// draft that never re-syncs when the metric arrives.
export function CustomMetricForm() {
  const { type, metricId } = useParams<{ type: string; metricId?: string }>();
  const { getMetric, loading } = useCustomMetrics();
  const { loading: overridesLoading } = useMetricOverrides();
  const { health, performance, competition } = useData();

  // /add-metric/new (the "Add Personal Metric" button) has no :type, so
  // treat it as "health" to pass the check below. It doesn't pick a category.
  const routeType =
    type === undefined && metricId === undefined ? "health" : type;

  if (!isAuthorableType(routeType)) {
    return <Navigate to="/setup/tracking" replace />;
  }

  if (metricId) {
    // Built-in metric id? Route to the goal/axis override form. The
    // built-in registries resolve synchronously, so this is decided
    // before the custom-metric snapshot is consulted below. Built-in
    // ids (e.g. "leanMass") never collide with custom-metric ids.
    const builtIns =
      routeType === "health"
        ? [...HEALTH_METRICS, ...ADDABLE_HEALTH]
        : routeType === "performance"
          ? [...PERFORMANCE_METRICS, ...ADDABLE_PERFORMANCE]
          : [...COMPETITION_METRICS, ...ADDABLE_COMPETITION];
    const builtIn = builtIns.find((m) => m.id === metricId);
    if (builtIn) {
      // Wait for the override snapshot before mounting the form. The
      // form's useState seeds its goal/axis fields from getOverride()
      // and lookupGoalLine() exactly once at mount; rendering it
      // before the snapshot lands would seed with defaults and could
      // overwrite an existing override on save.
      if (overridesLoading) {
        return <p className={css.loading}>Loading…</p>;
      }
      return <MetricOverrideForm metric={builtIn} />;
    }

    if (loading) {
      return <p className={css.loading}>Loading…</p>;
    }
    const editing = getMetric(metricId);
    if (!editing) {
      return <Navigate to="/setup/tracking" replace />;
    }
    // Redirect to the canonical type-matched route if the URL :type
    // disagrees with the metric's actual metricType. Without this,
    // Cancel/Save/Delete navigation in the body would go back to the
    // wrong type's list page.
    if (editing.metricType !== routeType) {
      return (
        <Navigate
          to={`/add-metric/${editing.metricType}/${editing.id}`}
          replace
        />
      );
    }
    // The body's edit-confirmation guard reads health/performance/
    // competition entries to decide whether changing input type or unit
    // needs user confirmation. While those logs are still loading, the
    // body would fall back to empty arrays and silently skip the prompt
    // — wait for all three to land so the prompt fires reliably.
    if (
      health.status !== "loaded" ||
      performance.status !== "loaded" ||
      competition.status !== "loaded"
    ) {
      return <p className={css.loading}>Loading…</p>;
    }
    return <CustomMetricFormBody editing={editing} />;
  }

  // Create path. Gate on the custom-metric snapshot the same way the edit
  // path does: the body's duplicate-name guard builds its `existingNames`
  // set from `metrics`, which is empty until the first snapshot lands. A
  // deep-link/hard-refresh onto /add-metric/:type/new before that window
  // closes would otherwise check a new name only against the synchronous
  // built-ins — missing the user's own custom metrics — and addMetric
  // re-checks id uniqueness, never name, so a self-duplicate could be
  // saved with no warning and no fallback.
  if (loading) {
    return <p className={css.loading}>Loading…</p>;
  }
  return <CustomMetricFormBody editing={undefined} />;
}

interface BodyProps {
  editing: CustomMetricDef | undefined;
}

function CustomMetricFormBody({ editing }: BodyProps) {
  const navigate = useNavigate();
  const { metrics, addMetric, updateMetric, deleteMetric } = useCustomMetrics();
  const { health, performance, competition } = useData();
  const { loadState, updateProfile, setTrackedMetrics } = useUser();
  const healthEntries =
    health.status === "loaded" ? health.entries : [];
  const performanceEntries =
    performance.status === "loaded" ? performance.entries : [];
  const competitionEntries =
    competition.status === "loaded" ? competition.entries : [];

  const [draft, setDraft] = useState<DraftState>(() => {
    if (!editing) {
      return {
        ...EMPTY_DRAFT,
        metricType: null,
        // Until a category is picked, start with Wellness's schedule.
        schedule: defaultScheduleForType("health"),
      };
    }
    const topLevel = inferTopLevel(editing);
    return {
      metricType: editing.metricType,
      topLevel,
      // Seed from the saved schedule; absent (legacy doc) => irregular.
      schedule: resolveSchedule(editing.schedule),
      name: editing.name,
      inputType: editing.inputType,
      unit: editing.unit ?? "",
      // Time is inferred from the presence of timePrecision; the
      // canonical unit and precision come straight from the saved def
      // (the free-form Unit field is disabled and ignored for time).
      numericFormat: editing.timePrecision ? "time" : "number",
      timeUnit: canonicalTimeUnit(editing.unit),
      timePrecision: editing.timePrecision === "m" ? "m" : "s",
      goalRaw: String(editing.goalRaw ?? 0),
      heroName: editing.heroName ?? "",
      heroGoalRaw:
        editing.heroGoalRaw !== undefined ? String(editing.heroGoalRaw) : "",
      yTopRaw: String(editing.yTopRaw ?? 0),
      yBottomRaw: String(editing.yBottomRaw ?? 0),
      avgDecimals: String(editing.avgDecimals ?? 1),
      // ?? "" so docs written before referenceUrl was added (or by an
      // external tool that omitted the field) don't crash the controlled
      // input on undefined.
      referenceUrl: editing.referenceUrl ?? "",
      chartType: editing.chartType ?? "bar",
      // Y/N opens with an empty draft.levels: the editor + buildPayload
      // both substitute YN_LEVELS for that case, so storing the canonical
      // pair in draft.levels would just be dead state — and would muddy a
      // future Categorical detour by carrying the Y/N rows into the
      // editable table.
      levels: topLevel === "yn" ? [] : (editing.levels ?? []),
      scaleDisplay: editing.scaleDisplay === "dropdown" ? "dropdown" : "cards",
    };
  });
  const [error, setError] = useState<string | null>(null);
  // Until the user changes the schedule, it follows the category's default.
  const [scheduleTouched, setScheduleTouched] = useState(false);
  // ScheduleField's key. ScheduleField sets its count box only at mount, so
  // a category change that sets a new default schedule must remount it.
  // Nothing else should, or a schedule edit would lose focus and input.
  const [scheduleResetCount, setScheduleResetCount] = useState(0);

  // The set of names a new/edited metric must not collide with: every
  // built-in default (on + addable, all three types) plus the user's own
  // custom metrics, normalized for case-insensitive comparison. The
  // metric being edited is excluded so re-saving it without a rename
  // doesn't flag its own name as a duplicate.
  const existingNames = useMemo(() => {
    const set = new Set<string>();
    const addAll = (defs: readonly { name: string }[]) => {
      for (const d of defs) set.add(normalizeMetricName(d.name));
    };
    addAll(HEALTH_METRICS);
    addAll(PERFORMANCE_METRICS);
    addAll(COMPETITION_METRICS);
    addAll(ADDABLE_HEALTH);
    addAll(ADDABLE_PERFORMANCE);
    addAll(ADDABLE_COMPETITION);
    for (const m of metrics) {
      if (m.id === editing?.id) continue;
      set.add(normalizeMetricName(m.name));
    }
    return set;
  }, [metrics, editing]);

  const trimmedName = draft.name.trim();
  const isDuplicateName =
    trimmedName !== "" && existingNames.has(normalizeMetricName(trimmedName));
  const suggestedName = isDuplicateName
    ? suggestUniqueName(trimmedName, existingNames)
    : null;

  function switchCategory(next: AuthorableCustomMetricType) {
    setDraft((prev) => ({
      ...prev,
      metricType: next,
      schedule: scheduleTouched ? prev.schedule : defaultScheduleForType(next),
    }));
    if (!scheduleTouched) setScheduleResetCount((n) => n + 1);
  }

  function switchTopLevel(next: TopLevelKind) {
    setDraft((prev) => {
      if (next === "numeric") {
        return { ...prev, topLevel: next, inputType: "numeric", levels: [] };
      }
      if (next === "yn") {
        // Y/N is a constant preset, not a user-edited state. Leave
        // prev.levels alone so a user who was mid-edit on Categorical
        // can tab back without their rows being overwritten. The
        // levels editor render and buildPayload both substitute
        // YN_LEVELS for Y/N regardless of what's in draft.levels.
        //
        // Reset avgDecimals to the canonical default so a value the
        // user set in Numeric mode doesn't silently persist into a
        // Y/N save (the decimals field is greyed in Y/N, so any
        // residual value would feel like a hidden-state bug).
        return { ...prev, topLevel: next, inputType: "radio", avgDecimals: "1" };
      }
      // Categorical: preserve existing rows when the user is toggling
      // back from Y/N or returning to a partially-edited table. Seed two
      // empty rows on first entry so the table isn't a bare header — the
      // minimum the form accepts on submit is two levels.
      const levels =
        prev.levels.length > 0
          ? prev.levels
          : [
              { label: "", value: undefined },
              { label: "", value: undefined },
            ];
      return { ...prev, topLevel: next, inputType: "radio", levels };
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = draft.name.trim();
    if (!trimmed) {
      setError("Name is required.");
      return;
    }
    if (trimmed.length > NAME_MAX) {
      setError(`Name must be ${NAME_MAX} characters or fewer.`);
      return;
    }
    // Save is disabled while a collision warning is showing; this guards
    // the Enter-key / stale-state path so a duplicate name can never be
    // persisted without the user resolving it.
    if (isDuplicateName) {
      return;
    }
    // An edit never changes the category, even if the draft somehow did.
    const category = editing ? editing.metricType : draft.metricType;
    if (!category) {
      setError("Choose a category before saving.");
      return;
    }
    const referenceUrl = draft.referenceUrl.trim();
    if (referenceUrl) {
      // Two-step validation:
      //   1. WHATWG URL parse — the browser's native input-type=url
      //      feedback is permissive, and jsdom is more so. The parse
      //      catches truly malformed strings.
      //   2. Protocol check — `new URL()` accepts `javascript:`,
      //      `data:`, `file:`, etc. The value is rendered into an
      //      `<a href>` on MetricDetail, so a `javascript:` URL would
      //      execute arbitrary code on click. Restrict to http/https.
      let parsed: URL;
      try {
        parsed = new URL(referenceUrl);
      } catch {
        setError(
          "Reference URL must be a valid http:// or https:// URL.",
        );
        return;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        setError(
          "Reference URL must use http:// or https://.",
        );
        return;
      }
    }

    let payload: Omit<CustomMetricDef, "id" | "ownerId" | "createdAt" | "updatedAt">;
    try {
      payload = buildPayload(draft, trimmed, referenceUrl, category);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid form.");
      return;
    }
    // Schedule is orthogonal to the primitive/levels validation in
    // buildPayload, so it's attached here rather than threaded through.
    payload.schedule = draft.schedule;

    try {
      if (editing) {
        const inputTypeChanged = payload.inputType !== editing.inputType;
        const unitChanged = (payload.unit ?? "") !== (editing.unit ?? "");
        // Compare ordinal level values by their multiset (sorted), so a
        // pure row-reorder that keeps the same numeric values doesn't
        // trip the prompt (entries stored as the numeric corollary keep
        // their meaning) but a remap or length change does. Labels and
        // colors are display-only and don't reinterpret stored entries,
        // so they aren't part of the diff.
        const levelsChanged = !sameLevelValues(payload.levels, editing.levels);
        const timePrecisionChanged =
          (payload.timePrecision ?? undefined) !== (editing.timePrecision ?? undefined);
        const dataShapingChanged =
          inputTypeChanged || unitChanged || levelsChanged || timePrecisionChanged;
        if (
          dataShapingChanged &&
          hasEntriesForMetric(
            editing.id,
            healthEntries,
            performanceEntries,
            competitionEntries,
          )
        ) {
          const fields = [
            inputTypeChanged ? "input type" : null,
            unitChanged ? "unit" : null,
            levelsChanged ? "level values" : null,
            timePrecisionChanged ? "time precision" : null,
          ]
            .filter(Boolean)
            .join(" and ");
          if (
            !window.confirm(
              `Changing the ${fields} will affect entries you have already logged. Continue?`,
            )
          ) {
            return;
          }
        }
        // Pass timePrecision explicitly: a value keeps it, `null` clears
        // it (Format toggled Time -> Number), and the hero is cleared the
        // same way when removed. buildPayload omits those keys when they
        // don't apply, so the ?? null makes the clear intent explicit
        // rather than relying on updateMetric inferring deletion from an
        // absent key.
        await updateMetric(editing.id, {
          ...payload,
          timePrecision: payload.timePrecision ?? null,
          heroName: payload.heroName ?? null,
          heroGoalRaw: payload.heroGoalRaw ?? null,
        });
      } else {
        const def = await addMetric(payload);
        // Auto-track the newly created metric. Putting it first in the
        // tracked-ids list makes it the first row of its section on
        // Tracked Metrics Setup, which renders trackedIds first in their
        // stored order.
        //
        // The write is not awaited. Firestore's local cache shows the new
        // order on the setup page at once, but the promise resolves only
        // when the server confirms. Offline, awaiting it would leave Save
        // hanging until the device reconnects. The metric itself is
        // already saved; if the server rejects this write, Firestore
        // undoes it and the metric shows unchecked in its section, where
        // the user can check it. So a failure is only logged.
        const profile =
          loadState.status === "loaded" ? loadState.profile : null;
        const builtIns =
          category === "health"
            ? HEALTH_METRICS
            : category === "performance"
              ? PERFORMANCE_METRICS
              : COMPETITION_METRICS;
        const trackedField =
          category === "health"
            ? "trackedHealthMetrics"
            : category === "performance"
              ? "trackedPerformanceMetrics"
              : "trackedCompetitionMetrics";
        const currentIds =
          (category === "health"
            ? profile?.trackedHealthMetrics
            : category === "performance"
              ? profile?.trackedPerformanceMetrics
              : profile?.trackedCompetitionMetrics) ??
          builtIns.map((m) => m.id);
        const next = [def.id, ...currentIds];
        const logTrackFailure = (err: unknown) =>
          logError(err, {
            stage: "customMetricForm.trackNewMetric",
            metricId: def.id,
            category,
          });
        if (!profile) {
          updateProfile({ [trackedField]: next }).catch(logTrackFailure);
        } else {
          setTrackedMetrics(category, next).catch(logTrackFailure);
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to save custom metric", err);
      setError("Couldn't save your metric. Please try again.");
      return;
    }
    navigate("/setup/tracking");
  }

  async function handleDelete() {
    if (!editing) return;
    if (!window.confirm(`Delete "${editing.name}"? Past entries become invisible.`)) {
      return;
    }
    try {
      await deleteMetric(editing.id);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Failed to delete custom metric", err);
      setError("Couldn't delete your metric. Please try again.");
      return;
    }
    navigate("/setup/tracking");
  }

  function update<K extends keyof DraftState>(key: K, value: DraftState[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  const isTime = draft.topLevel === "numeric" && draft.numericFormat === "time";
  // Unit is a common field for every type (Numeric, Scale, Y/N). The one
  // exception is numeric Time mode, which derives its unit from the
  // Unit(hr|min|sec) select below, so the free-form Unit text field is greyed
  // out only in that mode.
  const unitDisabled = isTime;
  const goalDisabled = draft.topLevel === "yn";
  const yAxisDisabled = draft.topLevel !== "numeric";
  // Y/N's only possible values are 0 and 1, so the decimals setting
  // applies to the formatted average display. The form holds it fixed
  // at the EMPTY_DRAFT default so the user doesn't fiddle with a knob
  // whose effect is tangential to the Y/N concept. Time at minute
  // precision has nothing after the decimal point to round either.
  const decimalsDisabled =
    draft.topLevel === "yn" || (isTime && draft.timePrecision === "m");

  // Y/N is a constant preset that doesn't live in draft.levels (so the
  // user's Categorical edits survive a Y/N detour). Resolve the
  // effective levels here so both the y-range derivation and the
  // editor render see the right shape.
  const effectiveLevels =
    draft.topLevel === "yn" ? YN_LEVELS : draft.levels;

  // For ordinal kinds the y-axis is derived from levels at submit-time;
  // mirror that derivation into the (disabled) display fields so users
  // see what will actually be saved instead of stale Numeric defaults.
  // Partial entries (some level values blank) still show the range over
  // whatever's been filled in; an empty table shows blanks.
  const yRangeDisplay =
    draft.topLevel === "numeric"
      ? { top: draft.yTopRaw, bottom: draft.yBottomRaw }
      : deriveLevelRangeDisplay(effectiveLevels);

  return (
    <>
      <div className={css.coachArea}>
        <CoachCard screen={editing ? "editMetric" : "addMetric"} />
      </div>
      <form className={css.form} onSubmit={handleSubmit} noValidate>
        <TextField
          id="cm-name"
          label="Metric Name"
          value={draft.name}
          maxLength={NAME_MAX}
          onChange={(e) => update("name", e.target.value)}
          tourTarget="form-name"
        />

        <If condition={isDuplicateName}>
          <div className={css.nameWarning} role="alert">
            <p className={css.nameWarningText}>
              A metric named "{trimmedName}" already exists.
            </p>
            <button
              type="button"
              className={css.nameWarningAction}
              onClick={() => {
                if (suggestedName) update("name", suggestedName);
              }}
            >
              Use "{suggestedName}" instead
            </button>
          </div>
        </If>

        {/* Goal sits right after Name so the athlete sees it's theirs to
            set. */}
        <TextField
          id="cm-goal"
          label="Goal"
          type="number"
          inputMode="decimal"
          value={draft.goalRaw}
          disabled={goalDisabled}
          onChange={(e) => update("goalRaw", e.target.value)}
          tourTarget="form-goal"
        />

        <If condition={draft.topLevel === "numeric"}>
          <div data-tour="form-hero">
            <TextField
              id="cm-hero"
              label="Hero (optional)"
              value={draft.heroName}
              maxLength={HERO_NAME_MAX}
              onChange={(e) => update("heroName", e.target.value)}
            />
            <TextField
              id="cm-hero-goal"
              label="Hero goal (optional)"
              type="number"
              inputMode="decimal"
              value={draft.heroGoalRaw}
              onChange={(e) => update("heroGoalRaw", e.target.value)}
            />
          </div>
        </If>

        <TextField
          id="cm-unit"
          label="Unit (optional)"
          value={draft.unit}
          disabled={unitDisabled}
          onChange={(e) => update("unit", e.target.value)}
          tourTarget="form-unit"
        />

        <ScheduleField
          key={scheduleResetCount}
          idPrefix="cm-schedule"
          value={draft.schedule}
          onChange={(s) => {
            setScheduleTouched(true);
            update("schedule", s);
          }}
        />

        <div
          className={clsx(css.categoryField, editing && css.categoryLocked)}
          data-tour="form-category"
        >
          <fieldset
            className={css.typeChooser}
            aria-describedby="cm-category-hint"
          >
            <legend className={clsx(fields.fieldLabel, css.typeChooserLegend)}>
              Category
              <If condition={!!editing}>
                <LockIcon className={css.legendLockIcon} aria-hidden="true" />
              </If>
            </legend>
            {METRIC_CATEGORY_ORDER.map((t) => (
              <label
                key={t}
                className={clsx(
                  css.typeOption,
                  editing && draft.metricType !== t && css.typeOptionLocked,
                )}
              >
                <input
                  type="radio"
                  className={radioCss.radio}
                  name="cm-category"
                  value={t}
                  checked={draft.metricType === t}
                  disabled={!!editing}
                  onChange={() => switchCategory(t)}
                />
                {METRIC_CATEGORY_LABELS[t]}
              </label>
            ))}
          </fieldset>
          <p id="cm-category-hint" className={css.categoryHint}>
            Can't be changed once metric is saved.
          </p>
        </div>

        <fieldset className={css.typeChooser} data-tour="form-type">
          <legend className={clsx(fields.fieldLabel, css.typeChooserLegend)}>Type</legend>
          <label className={css.typeOption}>
            <input
              type="radio"
              className={radioCss.radio}
              name="cm-toplevel"
              value="numeric"
              checked={draft.topLevel === "numeric"}
              onChange={() => switchTopLevel("numeric")}
            />
            Numeric
          </label>
          <label className={css.typeOption}>
            <input
              type="radio"
              className={radioCss.radio}
              name="cm-toplevel"
              value="categorical"
              checked={draft.topLevel === "categorical"}
              onChange={() => switchTopLevel("categorical")}
            />
            Scale
          </label>
          <label className={css.typeOption}>
            <input
              type="radio"
              className={radioCss.radio}
              name="cm-toplevel"
              value="yn"
              checked={draft.topLevel === "yn"}
              onChange={() => switchTopLevel("yn")}
            />
            Y/N
          </label>
        </fieldset>

        <If condition={draft.topLevel === "numeric"}>
          <fieldset className={css.typeChooser} data-tour="form-format">
            <legend className={clsx(fields.fieldLabel, css.typeChooserLegend)}>Format</legend>
            <label className={css.typeOption}>
              <input
                type="radio"
                className={radioCss.radio}
                name="cm-format"
                value="number"
                checked={draft.numericFormat === "number"}
                onChange={() => update("numericFormat", "number")}
              />
              Number
            </label>
            <label className={css.typeOption}>
              <input
                type="radio"
                className={radioCss.radio}
                name="cm-format"
                value="time"
                checked={draft.numericFormat === "time"}
                onChange={() => update("numericFormat", "time")}
              />
              Time
            </label>
          </fieldset>
        </If>

        <If condition={isTime}>
          <div className={css.row} data-tour="form-time-row">
            <SelectField
              id="cm-time-unit"
              label="Unit"
              options={[
                { value: "hr", label: "hr" },
                { value: "min", label: "min" },
                { value: "sec", label: "sec" },
              ]}
              value={draft.timeUnit}
              onChange={(e) => {
                const u = e.target.value as "hr" | "min" | "sec";
                // Keep precision <= unit: only hr allows a precision
                // choice (m or s); min and sec force s.
                const p = u === "hr" ? draft.timePrecision : "s";
                setDraft((prev) => ({ ...prev, timeUnit: u, timePrecision: p }));
              }}
            />
            <SelectField
              id="cm-time-precision"
              label="Precision"
              // Precision must be finer than the unit: hr offers minutes or
              // seconds; min and sec force seconds (the select is also
              // disabled for sec, whose only value is seconds).
              options={[
                ...(draft.timeUnit === "hr"
                  ? [{ value: "m", label: "minutes" }]
                  : []),
                { value: "s", label: "seconds" },
              ]}
              value={draft.timePrecision}
              disabled={draft.timeUnit === "sec"}
              onChange={(e) => update("timePrecision", e.target.value as "m" | "s")}
            />
          </div>
        </If>

        <If condition={draft.topLevel === "categorical"}>
          <div className={css.levelsBlock} data-tour="form-levels">
            <label className={fields.fieldLabel}>Scale levels</label>
            <CustomMetricLevelsEditor
              levels={effectiveLevels}
              onChange={(next) => update("levels", next)}
            />
          </div>
          <SelectField
            id="cm-scale-display"
            label="Display style"
            tourTarget="form-display-style"
            hint="Cards show colored buttons; Dropdown lists the levels in a menu."
            options={[
              { value: "cards", label: "Cards" },
              { value: "dropdown", label: "Dropdown" },
            ]}
            value={draft.scaleDisplay}
            onChange={(e) =>
              update("scaleDisplay", e.target.value as "cards" | "dropdown")
            }
          />
        </If>

        <div className={css.row} data-tour="form-yaxis">
          <TextField
            id="cm-ytop"
            label="Y-axis top"
            type="number"
            inputMode="decimal"
            value={yRangeDisplay.top}
            disabled={yAxisDisabled}
            onChange={(e) => update("yTopRaw", e.target.value)}
          />
          <TextField
            id="cm-ybot"
            label="Y-axis bottom"
            type="number"
            inputMode="decimal"
            value={yRangeDisplay.bottom}
            disabled={yAxisDisabled}
            onChange={(e) => update("yBottomRaw", e.target.value)}
          />
        </div>

        <TextField
          id="cm-dec"
          label="Decimals"
          type="number"
          inputMode="numeric"
          value={draft.avgDecimals}
          disabled={decimalsDisabled}
          onChange={(e) => update("avgDecimals", e.target.value)}
          tourTarget="form-decimals"
        />

        <TextField
          id="cm-ref"
          label="Reference URL (optional)"
          type="url"
          inputMode="url"
          value={draft.referenceUrl}
          onChange={(e) => update("referenceUrl", e.target.value)}
          tourTarget="form-reference"
        />

        <ChartTypeField
          name="cm-chart-type"
          value={draft.chartType}
          onChange={(v) => update("chartType", v)}
        />

        <MetricChartPreview
          {...buildCustomPreview(draft, editing, yRangeDisplay, effectiveLevels)}
        />

        {error && <p className={css.error}>{error}</p>}

        <div className={css.actions} data-tour="form-actions">
          <button type="button" className={css.secondary} onClick={() => navigate("/setup/tracking")}>
            Cancel
          </button>
          {editing && (
            <button
              type="button"
              className={css.danger}
              onClick={handleDelete}
              data-tour="form-delete"
            >
              Delete
            </button>
          )}
          <button type="submit" className={css.primary} disabled={isDuplicateName}>
            Save
          </button>
        </div>
      </form>
    </>
  );
}
