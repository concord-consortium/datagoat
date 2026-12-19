import type { CoachScreen } from "./coachCardContent";

// The guided tour behind each coach card's "More" button, one list per
// screen. The source of truth is the Onboarding tab of the DataGOAT spec
// sheet.
//
// Each step points at an element by its data-tour attribute. When a tour
// starts, a step whose element isn't on screen is left out (see
// resolveTourSteps), so one list covers every version of a screen. Some
// steps point at controls the app doesn't have yet (the Edit / Add Icon and
// Data Entry Log Preview); they appear once those controls get their hooks.

// A change to the highlight's shape for one step (see tourRingRects).
export type TourRingRect =
  // Round the ends, for pill-shaped controls.
  | { kind: "pill" }
  // Keep the highlight this many px in from the scroll area's sides, for
  // targets that run edge to edge.
  | { kind: "inset"; px: number }
  // Pull the right edge in by this many px, for cells wider than their text.
  | { kind: "tightRight"; px: number }
  // Reach down to the lowest descendant, for targets whose content overflows
  // their box.
  | { kind: "includeOverflow" }
  // Move the right edge to halfway between the target's text and the
  // element with this data-tour id.
  | { kind: "rightHalfTo"; target: string };

export interface TourStep {
  // The data-tour id of the element the step highlights.
  target: string;
  title: string;
  body: string;
  // Shown only during the athlete's first visit (see coachSession).
  firstVisitOnly?: boolean;
  ringRect?: TourRingRect;
  // Different text while another element (by data-tour id) is on screen.
  alternate?: { whenTarget: string; body: string };
}

// Edit Metric and Add Personal Metric share their form fields and most of
// their text. Each entry gives the Edit text, and the Add text when it
// differs.
interface FormStep {
  target: string;
  edit: { title: string; body: string };
  add?: { title: string; body: string };
  ringRect?: TourRingRect;
}

const FORM_STEPS: FormStep[] = [
  {
    target: "form-name",
    edit: {
      title: "Metric Name",
      body: "A padlock means the field is locked — built-in metrics keep their names. A metric you add yourself can be called whatever you like.",
    },
    add: {
      title: "Name your metric",
      body: "Whatever you’d call it yourself. This is the name you’ll see on your Log and your charts.",
    },
  },
  {
    target: "form-goal",
    edit: {
      title: "Goal",
      body: "The number you’re aiming for. It shows up as a line on your chart so you can see where you stand.",
    },
    add: {
      title: "Your Goal",
      body: "The number you’re aiming for. It becomes a line across your chart so you can see where you stand.",
    },
  },
  {
    target: "form-hero",
    edit: {
      title: "Hero Goal",
      body: "Add the name and the performance of your favorite athlete or coach for this metric and shoot for the stars!",
    },
  },
  {
    target: "form-unit",
    edit: {
      title: "Unit",
      body: "What this metric is measured in. Locked on most built-in metrics; a few let you switch, like kilograms or pounds.",
    },
    add: {
      title: "Unit",
      body: "What it’s measured in — reps, kilograms, a level. Leave it blank if a bare number says it.",
    },
  },
  {
    target: "form-icon",
    edit: {
      title: "Icon",
      body: "The little picture that stands for this metric. Locked on built-in ones; pick your own for a metric you add.",
    },
    add: {
      title: "Icon",
      body: "Pick the little picture that stands for your metric everywhere it appears.",
    },
  },
  {
    target: "form-schedule",
    edit: {
      title: "Schedule",
      body: "How often you plan to log it — every day, now and then, or only when it happens.",
    },
  },
  {
    target: "form-times",
    edit: {
      title: "Number of Times",
      body: "Recording it more than once per day, week, or month? Say how many times and you’ll get a row for each.",
    },
  },
  {
    target: "form-category",
    edit: {
      title: "Category",
      body: "Which group your metric joins on the Tracked Metrics Setup screen.",
    },
    add: {
      title: "Category",
      body: "Which group it joins on your Tracked Metrics Setup screen. It also sets the schedule above.",
    },
  },
  {
    target: "form-type",
    edit: {
      title: "Type",
      body: "How you’ll record it: a number, a set of levels, or a simple yes or no.",
    },
  },
  {
    target: "form-format",
    edit: {
      title: "Format",
      body: "Is the number a plain count, or a length of time? Only applies when Type is Numeric.",
    },
    add: {
      title: "Format",
      body: "Is that number a plain count, or a length of time?",
    },
  },
  {
    target: "form-time-row",
    edit: {
      title: "Unit and Precision",
      body: "The unit a time is entered in, and how fine it goes. Precision is never coarser than the unit you pick.",
    },
    add: {
      title: "Unit and Precision",
      body: "The unit a time is entered in, and how fine it goes. Precision is never coarser than the unit.",
    },
  },
  {
    target: "form-levels",
    edit: {
      title: "Scale Levels",
      body: "Name each level, give it a value, and pick its color. Add or remove rows until it fits.",
    },
    add: {
      title: "Scale Levels",
      body: "Name each level, give it a value, and pick its color. Add or remove rows until the scale fits.",
    },
  },
  {
    target: "form-display-style",
    edit: {
      title: "Display Style",
      body: "How the levels are offered when you log one — as color cards, or as a dropdown.",
    },
    add: {
      title: "Display Style",
      body: "How those levels are offered when you log one — as color cards, or as a dropdown.",
    },
  },
  {
    target: "form-log-preview",
    edit: {
      title: "Data Entry Log Preview",
      body: "Exactly how this metric will look when you log it, updating as you change the settings above. Try it here — don’t worry, nothing you enter here is saved.",
    },
    add: {
      title: "Data Entry Log Preview",
      body: "Your metric as it will look when you log it, changing as you change the settings above. Try it here — don’t worry, nothing you enter here is saved.",
    },
  },
  {
    target: "form-yaxis",
    edit: {
      title: "Y-Axis Top and Bottom",
      body: "Optional. Set the top and bottom of the chart yourself if the automatic range doesn’t suit.",
    },
  },
  {
    target: "form-decimals",
    edit: {
      title: "Decimals",
      body: "How many decimal places to show in your averages. For a time metric, it also sets how precise the seconds are.",
    },
  },
  {
    target: "form-reference",
    edit: {
      title: "Reference URL",
      body: "Optional. A link to where this metric is explained, for the Learn More button on its info screen.",
    },
  },
  {
    target: "form-chart-preview",
    edit: {
      title: "Chart Preview",
      body: "How your chart will look once you’ve logged a few entries — goal line and all.",
    },
  },
  {
    target: "form-range",
    edit: {
      title: "Date Range",
      body: "Change how much of the chart you see at once, from a week up to everything you’ve logged.",
    },
    ringRect: { kind: "pill" },
  },
  {
    target: "form-actions",
    edit: {
      title: "Save It",
      body: "Save keeps your changes and Cancel drops them.",
    },
    add: {
      title: "Save It",
      body: "Save adds your metric to the list. Cancel drops it and nothing is kept.",
    },
  },
];

// The data-tour id of the Edit form's Delete button. Its presence switches
// the Save step to its alternate text.
const FORM_DELETE_TARGET = "form-delete";

function formSteps(form: "edit" | "add"): TourStep[] {
  return FORM_STEPS.map(({ target, edit, add, ringRect }) => {
    const text = form === "add" && add ? add : edit;
    const step: TourStep = { target, ...text };
    if (ringRect) step.ringRect = ringRect;
    if (form === "edit" && target === "form-actions") {
      step.alternate = {
        whenTarget: FORM_DELETE_TARGET,
        body: "Save keeps your changes and Cancel drops them. Or Delete it.",
      };
    }
    return step;
  });
}

export const TOUR_STEPS: Record<CoachScreen, TourStep[]> = {
  profile: [
    {
      target: "profile-fullname",
      firstVisitOnly: true,
      title: "Fill In Your Details",
      body: "Start with your name, then work your way down the page. Your age, height, weight and athlete type help DataGOAT show your numbers in context.",
    },
    {
      target: "profile-setup-tracking",
      firstVisitOnly: true,
      title: "Choose What to Track",
      body: "Tap here to go pick the metrics you want to log — things like hydration (urine color), sleep and practice time. You can come back and change your picks whenever you like.",
    },
  ],

  // The row steps point at the first row of the Wellness section.
  trackedMetricsSetup: [
    {
      target: "setup-add-metric",
      title: "Add Your Own Metric",
      body: "Don’t see what you need? Add your own custom metric to a group.",
    },
    {
      target: "setup-section-header",
      title: "Metrics Grouped by Category",
      body: "Metrics are grouped into Wellness, Performance, and Competition. Each group header shows how many metrics you’re currently tracking — and you can hide or show a group by tapping its header.",
    },
    {
      target: "setup-drag-handle",
      title: "Reorder Your Metrics",
      body: "Drag the handle to reorder your metrics.",
    },
    {
      target: "setup-track-check",
      title: "Track a metric",
      body: "Check a box to track a metric — uncheck it anytime to stop.",
    },
    {
      target: "setup-metric-name",
      title: "Metric & schedule",
      body: "Each metric’s name, plus how often you’ll log it.",
      ringRect: { kind: "rightHalfTo", target: "setup-info-btn" },
    },
    {
      target: "setup-info-btn",
      title: "Learn more",
      body: "Tap the Info button for an explanation of each metric and what it measures.",
    },
    {
      target: "setup-edit-btn",
      title: "Edit a metric",
      body: "Tap the Edit button to adjust a metric’s goal, units, and settings.",
    },
    {
      target: "nav-menu",
      title: "Navigate Anytime",
      body: "Use the menu to jump to your Dashboard, Data Entry Log, or Profile whenever you like.",
    },
    {
      // Only the enabled Home link carries this hook, so the step drops out
      // during onboarding, when the header shows a disabled stand-in.
      target: "nav-home",
      title: "Jump to Your Dashboard",
      body: "Tap the grid icon to go straight to your Dashboard from any screen.",
    },
    {
      // The app always shows this button, so the first-visit rule hides
      // the step from returning athletes instead.
      target: "setup-go-to-dashboard",
      firstVisitOnly: true,
      title: "You’re all set",
      body: "All set? Head to your Dashboard to start logging.",
    },
  ],

  dashboard: [
    {
      target: "dash-calendar",
      title: "Your Activity Calendar",
      body: "The calendar shows which days you logged data — a filled square means every metric was entered, a darker one means some, and an empty one means none. Tap on a date to enter or review that day’s data in your Data Entry Log.",
    },
    {
      target: "dash-log-today",
      title: "Log Today’s Metrics",
      body: "Tap here to jump to your Data Entry Log and record today’s numbers.",
    },
    {
      target: "dash-chart-picker",
      title: "Chart Any Metric",
      body: "Pick any metric you’re tracking to chart it below.",
    },
    {
      target: "dash-chart",
      title: "See Your Trends",
      body: "Your selected metric is graphed here so you can spot patterns and progress at a glance.",
      ringRect: { kind: "includeOverflow" },
    },
    {
      target: "dash-range",
      title: "Change the Time Range",
      body: "Zoom from the last 7 days out to a full year to see short- and long-term trends.",
      ringRect: { kind: "pill" },
    },
    {
      target: "dash-chart-type",
      title: "Bar or Pie",
      body: "Choose between a daily bar graph that shows goals or a summary pie chart that shows % of days you have achieved that goal.",
      ringRect: { kind: "pill" },
    },
    {
      target: "dash-quick-view",
      title: "Quick View",
      body: "Every metric you track gets a mini card like this — showing its average and a sparkline.",
    },
    {
      target: "dash-codap",
      title: "Dig Deeper in CODAP",
      body: "Send your data to CODAP to explore it with charts, graphs, and analyses of your own.",
    },
  ],

  // The row steps point at the first row of the first open section.
  log: [
    {
      target: "log-date-nav",
      title: "Choose the Day",
      body: "The square next to the date shows how much you logged that day — filled means every metric was entered, a darker shade means some, and empty means none. Use the arrows to log or review another date.",
      ringRect: { kind: "inset", px: 12 },
    },
    {
      target: "log-day-note",
      title: "Notes for the Day",
      body: "Jot down anything about today that helps you understand your data later: how you felt, the weather, a great game or an injury. Pick an emoji to sum it up at a glance.",
    },
    {
      target: "log-section-header",
      title: "Grouped by Schedule",
      body: "Your metrics are grouped by how often you log them — daily metrics here, others in their own sections below. Tap a header to collapse or expand its group.",
    },
    {
      target: "log-avg",
      title: "Recent Average",
      body: "The Avg column shows your recent average for each metric, so you can see today’s entry in context — with a sparkline above it for a quick view of the trend.",
      ringRect: { kind: "tightRight", px: 3 },
    },
    {
      target: "log-metric-name",
      title: "Metric Details",
      body: "Tapping a metric’s name takes you to its Info screen. There you can learn what it measures and why it matters.",
      ringRect: { kind: "tightRight", px: 8 },
    },
    {
      target: "log-record",
      title: "Record Your Value",
      body: "Enter today’s value with the control that fits the metric — a color scale, a number field, or a simple Yes/No.",
    },
  ],

  metricInfo: [
    {
      target: "info-chart",
      title: "Your Numbers So Far",
      body: "Your own readings for this metric over time, with your goal marked.",
    },
    {
      target: "info-range",
      title: "Change the Time Range",
      body: "Zoom from the last 7 days out to everything you have logged, to see short- and long-term trends.",
      ringRect: { kind: "pill" },
    },
    {
      target: "info-definition",
      title: "What It Measures",
      body: "A plain-language definition, plus a link out to the research it comes from.",
    },
    {
      target: "info-category",
      title: "Which Group It Is In",
      body: "Wellness, Performance or Competition — the same groups as your Tracked Metrics Setup.",
    },
    {
      target: "info-who",
      title: "Who Records It",
      body: "Whether this is something you log yourself or someone on your staff measures.",
    },
    {
      target: "info-how",
      title: "How It Is Measured",
      body: "The method behind the number, so you know what it does and does not capture.",
    },
    {
      target: "info-goal",
      title: "What Is Your Goal",
      body: "How to choose a goal that fits your sport and your body.",
    },
    {
      target: "info-schedule",
      title: "How Often",
      body: "How often this one is logged — daily, a few times a year, or whenever it happens.",
    },
    {
      target: "info-questions",
      title: "Questions to Explore",
      body: "Ideas worth investigating with your own data — and a link to open it in CODAP.",
    },
    {
      target: "info-reference",
      title: "Where It Comes From",
      body: "The sources behind this metric, if you want to read further.",
    },
  ],

  editMetric: formSteps("edit"),
  addMetric: formSteps("add"),
};
