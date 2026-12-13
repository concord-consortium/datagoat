import type { CompetitionEntry, HealthEntry, PerformanceEntry } from "../types/data";
import type { MetricType } from "./types";
import { ADDABLE_PERFORMANCE } from "./addableMetrics";
import { HEALTH_METRICS } from "./healthMetrics";

// The accessor only needs a metric's id and type. Taking this minimal shape
// (rather than the UI-layer TrackedMetric) keeps this domain module free of a
// components -> metrics import edge; callers pass their richer TrackedMetric
// structurally.
export interface MetricRef {
  id: string;
  type: MetricType;
}

const RELATED_IDS = new Set(
  [...HEALTH_METRICS, ...ADDABLE_PERFORMANCE].filter((m) => m.related).map((m) => m.id),
);

export function isRelatedMetric(id: string): boolean {
  return RELATED_IDS.has(id);
}

// The id a related metric's game reading is stored and read under.
export function gameMetricId(id: string): string {
  return `${id}Game`;
}

// The five health built-ins stored as named fields on HealthEntry. Every
// other health metric (built-in Mood, all customs) lives in the customMetrics
// map. This list is the whole difference between the two health storage kinds,
// and the seam that collapses when storage is later unified.
export type HealthNamedField =
  | "hydration"
  | "sleepTime"
  | "sleepEfficiency"
  | "protein"
  | "leanMass";

export const NAMED_HEALTH_FIELDS: readonly HealthNamedField[] = [
  "hydration",
  "sleepTime",
  "sleepEfficiency",
  "protein",
  "leanMass",
];

export type MetricEntry = CompetitionEntry | HealthEntry | PerformanceEntry;

// Where a metric's scalar value is stored. availability is not a scalar and is
// never routed through here (isMetricFilled and the availability widget handle
// it directly).
export type StorageLoc =
  | { kind: "healthNamed"; field: HealthNamedField }
  | { kind: "healthCustom" }
  | { kind: "map" };

export function resolveStorage(tracked: MetricRef): StorageLoc {
  if (tracked.type === "health") {
    if ((NAMED_HEALTH_FIELDS as readonly string[]).includes(tracked.id)) {
      return { kind: "healthNamed", field: tracked.id as HealthNamedField };
    }
    return { kind: "healthCustom" };
  }
  return { kind: "map" };
}

export function getMetricValue(
  tracked: MetricRef,
  entry: MetricEntry,
): number | string | undefined {
  const loc = resolveStorage(tracked);
  switch (loc.kind) {
    case "healthNamed":
      return (entry as HealthEntry)[loc.field];
    case "healthCustom":
      return (entry as HealthEntry).customMetrics?.[tracked.id];
    case "map":
      return (entry as CompetitionEntry | PerformanceEntry).metrics?.[tracked.id];
  }
}

// One filled-definition shared by the chip resolver, the row components, and
// the health-only dashboard chips: a finite number (including 0 and negatives)
// or a non-empty trimmed string. Absent / undefined means "not logged."
export function scalarFilled(value: number | string | undefined): boolean {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") return value.trim() !== "";
  return false;
}

// Availability counts as filled iff practiceHeld is answered AND (practiceHeld
// is false OR practiceParticipation is answered) - the tree must be answered to
// its leaves. Same rule for game. "Answered" means typeof === "boolean".
export function availabilityFilled(entry: HealthEntry): boolean {
  const a = entry.availability;
  if (!a) return false;
  const practiceFilled =
    typeof a.practiceHeld === "boolean" &&
    (a.practiceHeld === false || typeof a.practiceParticipation === "boolean");
  const gameFilled =
    typeof a.gameHeld === "boolean" &&
    (a.gameHeld === false || typeof a.gameParticipation === "boolean");
  return practiceFilled && gameFilled;
}

export function isMetricFilled(tracked: MetricRef, entry: MetricEntry): boolean {
  if (tracked.type === "health" && tracked.id === "availability") {
    return availabilityFilled(entry as HealthEntry);
  }
  return scalarFilled(getMetricValue(tracked, entry));
}

export type WriteSlice = "competition" | "health" | "performance";

export interface MetricWrite {
  slice: WriteSlice;
  partial: Partial<MetricEntry>;
}

// undefined is passed through verbatim: set*Entry -> withDeleteSentinels turns
// it into a Firestore deleteField(). Do not coerce it to null or 0.
export function resolveWrite(
  tracked: MetricRef,
  value: number | string | undefined,
): MetricWrite {
  const loc = resolveStorage(tracked);
  switch (loc.kind) {
    case "healthNamed": {
      // Named health fields are numeric-only; a string here would be a caller
      // bug, so coerce it away rather than letting the cast smuggle it in.
      const numeric = typeof value === "number" ? value : undefined;
      return { slice: "health", partial: { [loc.field]: numeric } as Partial<HealthEntry> };
    }
    case "healthCustom":
      return { slice: "health", partial: { customMetrics: { [tracked.id]: value } } };
    case "map":
      return {
        slice: tracked.type === "performance" ? "performance" : "competition",
        partial: { metrics: { [tracked.id]: value } },
      };
  }
}
