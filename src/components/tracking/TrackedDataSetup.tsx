import { useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { useUser } from "../../contexts/UserContext";
import { useCustomMetrics } from "../../contexts/CustomMetricsContext";
import { useMetricOverrides } from "../../contexts/MetricOverridesContext";
import { HEALTH_METRICS } from "../../metrics/healthMetrics";
import { COMPETITION_METRICS } from "../../metrics/competitionMetrics";
import { PERFORMANCE_METRICS } from "../../metrics/performanceMetrics";
import {
  ADDABLE_HEALTH,
  ADDABLE_PERFORMANCE,
  ADDABLE_COMPETITION,
} from "../../metrics/addableMetrics";
import { customAsMetricDefinition } from "../../metrics/customMetricDefinition";
import type { MetricDefinition } from "../../metrics/types";
import { resolveSchedule } from "../../types/metricSchedule";
import { TrackedMetricsTable } from "./TrackedMetricsTable";
import DashboardIcon from "@/icons/dashboard.svg?react";
import PlusCircleIcon from "@/icons/plus-circle.svg?react";
import buttons from "../form/buttons.module.css";
import screenCss from "./TrackedDataSetup.module.css";

export function TrackedDataSetup() {
  const navigate = useNavigate();
  const { loadState, updateProfile, setTrackedMetrics } = useUser();
  const { metrics: allCustom } = useCustomMetrics();
  const { getOverride } = useMetricOverrides();

  // Each row's "Log: ..." line shows the effective schedule: the user's
  // override if they set one, else the metric's own.
  const scheduleFor = (def: MetricDefinition) =>
    resolveSchedule(def.schedule, getOverride(def.id)?.schedule);

  const profile =
    loadState.status === "loaded" ? loadState.profile : null;

  // Auto-clear the trackingSetupComplete gate as soon as a user with a
  // complete profile reaches this page. Testers got confused when they
  // toggled metrics (which auto-save per row), navigated away via the
  // hamburger, and discovered they were still locked to /profile +
  // /setup/tracking because they had not clicked the "Go To Dashboard"
  // button. Defaults are sensible (HEALTH_METRICS auto-populates
  // trackedHealthMetrics), every row edit auto-persists, and the
  // "Go To Dashboard" button remains as a navigation shortcut, so
  // flipping the flag on view is the lowest-surprise UX.
  useEffect(() => {
    if (profile?.profileComplete && !profile.trackingSetupComplete) {
      void updateProfile({ trackingSetupComplete: true });
    }
  }, [profile?.profileComplete, profile?.trackingSetupComplete, updateProfile]);

  // Custom metrics for each type, adapted to MetricDefinition shape.
  const customHealth = useMemo(
    () =>
      allCustom
        .filter((m) => m.metricType === "health")
        .map((m) => customAsMetricDefinition(m, "health")),
    [allCustom],
  );
  const customPerformance = useMemo(
    () =>
      allCustom
        .filter((m) => m.metricType === "performance")
        .map((m) => customAsMetricDefinition(m, "performance")),
    [allCustom],
  );
  const customCompetition = useMemo(
    () =>
      allCustom
        .filter((m) => m.metricType === "competition")
        .map((m) => customAsMetricDefinition(m, "competition")),
    [allCustom],
  );

  // Combined registries (built-ins + addables + customs) handed to
  // TrackedMetricsTable so users can browse every metric — default-on
  // entries appear pre-checked; default-off (addable) entries appear
  // unchecked. Custom ids are tracked in a Set so custom rows show the
  // custom-metric icon in the Info cell.
  const healthRegistry = useMemo(
    () => [...HEALTH_METRICS, ...ADDABLE_HEALTH, ...customHealth],
    [customHealth],
  );
  const performanceRegistry = useMemo(
    () => [...PERFORMANCE_METRICS, ...ADDABLE_PERFORMANCE, ...customPerformance],
    [customPerformance],
  );
  const competitionRegistry = useMemo(
    () => [
      ...COMPETITION_METRICS,
      ...ADDABLE_COMPETITION,
      ...customCompetition,
    ],
    [customCompetition],
  );
  const customHealthIds = useMemo(
    () => new Set(customHealth.map((m) => m.id)),
    [customHealth],
  );
  const customPerformanceIds = useMemo(
    () => new Set(customPerformance.map((m) => m.id)),
    [customPerformance],
  );
  const customCompetitionIds = useMemo(
    () => new Set(customCompetition.map((m) => m.id)),
    [customCompetition],
  );

  // First-time onboarding: every default-on built-in is checked.
  // Returning users keep whatever's in their profile. Addable +
  // custom metrics appear unchecked until the user explicitly tracks
  // them — matches the "Choose what to track" semantics of this page.
  const healthIds =
    profile?.trackedHealthMetrics ?? HEALTH_METRICS.map((m) => m.id);
  const performanceIds =
    profile?.trackedPerformanceMetrics ??
    PERFORMANCE_METRICS.map((m) => m.id);
  const competitionIds =
    profile?.trackedCompetitionMetrics ??
    COMPETITION_METRICS.map((m) => m.id);

  type TrackingType = "health" | "performance" | "competition";

  async function handleToggleCheck(
    type: TrackingType,
    id: string,
    checked: boolean,
  ) {
    const ids =
      type === "health"
        ? healthIds
        : type === "performance"
          ? performanceIds
          : competitionIds;
    const next = checked
      ? [...ids, id].filter((v, i, arr) => arr.indexOf(v) === i)
      : ids.filter((existing) => existing !== id);
    await persistOrCache(type, next);
  }

  async function handleChangeOrder(type: TrackingType, next: string[]) {
    await persistOrCache(type, next);
  }

  async function persistOrCache(type: TrackingType, next: string[]) {
    if (!profile) {
      const field =
        type === "health"
          ? "trackedHealthMetrics"
          : type === "performance"
            ? "trackedPerformanceMetrics"
            : "trackedCompetitionMetrics";
      await updateProfile({ [field]: next });
      return;
    }
    await setTrackedMetrics(type, next);
  }

  async function handleGoToDashboard() {
    await updateProfile({ trackingSetupComplete: true });
    navigate("/dashboard");
  }

  // The intro/welcome block renders only before tracking setup is
  // complete. When it's absent (return users), tighten the "Add Personal
  // Metric" button's top margin so it doesn't leave an empty gap.
  const showWelcome = !!profile && !profile.trackingSetupComplete;

  return (
    <div className={screenCss.screenContent}>
      {showWelcome && (
        <div className={screenCss.profileWelcome}>
          <h2 className={screenCss.profileWelcomeTitle}>Choose what to track</h2>
          <p>
            Select the training and competition data you want DataGOAT to
            collect. You can update these choices anytime.
          </p>
        </div>
      )}

      {/* One add button for all three sections. The form asks which
          category the new metric belongs to (Wellness by default). */}
      <Link
        to="/add-metric/new"
        className={clsx(
          screenCss.addMeasurementBtn,
          !showWelcome && screenCss.tightTop,
        )}
      >
        <PlusCircleIcon />
        Add Personal Metric
      </Link>

      <TrackedMetricsTable
        type="health"
        heading="Wellness Metrics"
        registry={healthRegistry}
        customIds={customHealthIds}
        trackedIds={healthIds}
        onChangeOrder={(ids) => void handleChangeOrder("health", ids)}
        onToggleCheck={(id, checked) =>
          void handleToggleCheck("health", id, checked)
        }
        scheduleFor={scheduleFor}
      />

      <TrackedMetricsTable
        type="performance"
        heading="Performance Metrics"
        registry={performanceRegistry}
        customIds={customPerformanceIds}
        trackedIds={performanceIds}
        onChangeOrder={(ids) => void handleChangeOrder("performance", ids)}
        onToggleCheck={(id, checked) =>
          void handleToggleCheck("performance", id, checked)
        }
        scheduleFor={scheduleFor}
      />

      <TrackedMetricsTable
        type="competition"
        heading="Competition Metrics"
        registry={competitionRegistry}
        customIds={customCompetitionIds}
        trackedIds={competitionIds}
        onChangeOrder={(ids) => void handleChangeOrder("competition", ids)}
        onToggleCheck={(id, checked) =>
          void handleToggleCheck("competition", id, checked)
        }
        scheduleFor={scheduleFor}
      />

      <div className={screenCss.dashboardBtnWrap}>
        <button
          type="button"
          className={buttons.setupBtn}
          onClick={handleGoToDashboard}
        >
          <DashboardIcon aria-hidden="true" />
          Go To Dashboard
          <span className={screenCss.arrow} aria-hidden="true">
            →
          </span>
        </button>
      </div>
    </div>
  );
}
