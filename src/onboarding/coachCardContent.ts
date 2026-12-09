// Text for the Goat-o-gram coach cards, one per screen. The source of truth
// is the Onboarding tab of the DataGOAT spec sheet. Em dashes in the sheet
// are written here as hyphens (CLAUDE.md); the curly apostrophes are kept.

export interface CoachCardText {
  heading: string;
  body: string;
}

export type CoachScreen =
  | "profile"
  | "trackedMetricsSetup"
  | "dashboard"
  | "log"
  | "metricInfo"
  | "editMetric"
  | "addMetric";

type SingleTextScreen = Exclude<CoachScreen, "profile">;

export const PROFILE_TEXT: Record<"firstVisit" | "returning", CoachCardText> = {
  firstVisit: {
    heading: "Welcome to DataGOAT!",
    body: "First, complete your profile. Then you’ll choose what data to track.",
  },
  returning: {
    heading: "Welcome Back!",
    body: "Your details are still here. Update your weight, athlete type, or anything else that’s changed.",
  },
};

export const SCREEN_TEXT: Record<SingleTextScreen, CoachCardText> = {
  trackedMetricsSetup: {
    heading: "Choose What to Track",
    body: "Select the Wellness, Performance, and Competition metrics you want DataGOAT to track. Or add your own.",
  },
  dashboard: {
    heading: "Your Dashboard",
    body: "This is your home base. Here you’ll see a snapshot of your recent activity, trends, and overall progress. Check back daily to stay on top of your goals.",
  },
  log: {
    heading: "Your Metrics Data Entry Log",
    body: "Record your metrics here. Logging consistently - even on rest days - helps you and your team spot patterns over time.",
  },
  metricInfo: {
    heading: "About This Metric",
    body: "Everything DataGOAT knows about a metric - what it measures, what a typical value looks like, and where the information comes from.",
  },
  editMetric: {
    heading: "Make It Yours",
    body: "Set a goal you are aiming for, choose how often you log it, and see exactly how it will appear before you save.",
  },
  addMetric: {
    heading: "Build Your Own",
    body: "Track something nobody thought of. Work down the form and the preview near the bottom shows your metric taking shape as you go.",
  },
};

// The text for one screen's card. Profile has two versions: one for an
// athlete's first visit and one for a returning athlete.
export function coachCardText(screen: CoachScreen, firstVisit: boolean): CoachCardText {
  if (screen === "profile") {
    return firstVisit ? PROFILE_TEXT.firstVisit : PROFILE_TEXT.returning;
  }
  return SCREEN_TEXT[screen];
}
