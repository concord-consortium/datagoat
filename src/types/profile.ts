export type Gender = "male" | "female" | "non-binary" | "unspecified";
export type AthleteType = "endurance" | "strength";

// A persisted dashboard graph pick. `range` is legacy: older builds saved
// it, but the chart now picks its range from the shown metric's cadence.
export interface DashboardChartSettings {
  metric?: string;
  range?: string;
}

// Daily reminder times, in the athlete's local time zone.
export type ReminderTime = "09:00" | "18:00";

// Daily reminder settings. The scheduled reminders function reads this.
// Each delivery method has its own part, so email reminders can later add
// `email` beside `push`.
export interface ReminderSettings {
  // IANA time zone name, e.g. "America/New_York". The app updates it on
  // start, and when it comes back into view, if the device's zone changed.
  // So reminders follow the device that last opened the app.
  timeZone: string;
  push?: { enabled: boolean; times: ReminderTime[] };
  // The weekdays (0 = Sunday … 6 = Saturday) with at least one tracked
  // metric due. Reminders skip the other days. The app keeps it up to date;
  // absent means remind every day.
  dueWeekdays?: number[];
}

export interface UserProfile {
  version: number;
  fullName: string;
  email: string;
  nickname: string;
  age: number;
  heightFt: number;
  heightIn: number;
  weight: number;
  gender: Gender;
  athleteType: AthleteType;
  competitionTerm: string;
  trackedHealthMetrics: string[];
  // Optional during the transition to a 3-section model (DGT-51).
  // Like the other tracked* arrays, this field may be absent on
  // newly-created profile docs: ProfileForm doesn't initialize it
  // on first write and TrackedDataSetup only stamps it when the
  // user toggles a Performance metric. Consumers fall back to a
  // default — either PERFORMANCE_METRICS.map(m => m.id) (empty
  // today) or [] depending on the call site.
  trackedPerformanceMetrics?: string[];
  trackedCompetitionMetrics: string[];
  // Dashboard graph picks. Optional, like the tracked* arrays:
  // absent on existing/newly-created docs, written lazily the first time
  // the user changes the chart's metric. `main` is current;
  // `health` is a read fallback; `performance`/`competition` are legacy
  // and no longer read.
  dashboardCharts?: {
    main?: DashboardChartSettings;
    health?: DashboardChartSettings;
    performance?: DashboardChartSettings;
    competition?: DashboardChartSettings;
  };
  // Daily reminders. Optional, like dashboardCharts: absent on
  // existing docs, written the first time the athlete turns reminders on.
  // Absent means off.
  reminders?: ReminderSettings;
  profileComplete: boolean;
  trackingSetupComplete: boolean;
}

// 'subscription' = onSnapshot errored (transient network, permission denied).
// 'migration' = the profile doc loaded but migrateDocument threw. Distinct so
// the retry UI can render honest copy: subscription errors are typically
// transient and benefit from retry; migration errors point at corrupt data
// and need support escalation. Both block the onboarding-form route guards
// to prevent setDoc(merge:true) from clobbering the unmigrated doc.
export type ProfileLoadErrorKind = "subscription" | "migration";

// fromCache: the result came from Firestore's local copy, not yet from the
// server. The local copy can be out of date, for example when the athlete
// changed the profile on another device.
export type ProfileLoadState =
  | { status: "loading" }
  | { status: "missing"; fromCache?: boolean }
  | { status: "loaded"; profile: UserProfile; fromCache?: boolean }
  | { status: "error"; error: unknown; kind: ProfileLoadErrorKind };
