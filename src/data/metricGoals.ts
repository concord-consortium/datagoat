// Per-metric goal text rendered under MetricDetail's "What Is Your Goal?"
// section. Ported verbatim from the prototype's showMetricDetail()
// (HTML around lines 6684-6721): static `goalValues` for metrics that
// don't vary by profile, plus `goalByProfile` for metrics keyed off
// gender/athleteType.
//
// Profile keys mirror the format used by PROFILE_CHART_GOALS:
// "${Gender}/${AthleteType}" with capitalized values (e.g.,
// "Male/Strength and Power"). The `[n]` placeholder appears in the
// prototype when a profile-keyed metric is missing a known mapping;
// MetricDetail renders the placeholder verbatim.

import { HEALTH_METRICS } from "../metrics/healthMetrics";

// metric.id -> static goal text (no profile dependency)
const STATIC_GOALS: Record<string, string> = {
  hydration: "to stay in the Hydrated range - pale yellow, levels 1-3",
  sleepTime: "to get 7-9 hours of sleep every night",
  availability:
    "to be available for more than 80% of your practices and {compTermPlural}",
  mood: "to rate your mood at 4 or higher on most days",
};

// metric.id -> profile-keyed goal text. Only the four built-in
// "${Gender}/${AthleteType}" keys are populated; profiles outside
// that set (Non-binary/*, Unspecified/*) render the prototype's
// literal "[n]" placeholder verbatim - the prototype's goalByProfile
// did not alias these, unlike PROFILE_CHART_GOALS.
const PROFILE_GOALS: Record<string, Record<string, string>> = {
  protein: {
    "Male/Strength and Power":
      "to get 1.4-2.2 g of protein per kg of body weight each day (0.6-1.0 g/lb)",
    "Male/Endurance":
      "to get 1.2-1.6 g of protein per kg of body weight each day (0.5-0.7 g/lb)",
    "Female/Strength and Power":
      "to get 1.4-2.2 g of protein per kg of body weight each day (0.6-1.0 g/lb)",
    "Female/Endurance":
      "to get 1.2-1.6 g of protein per kg of body weight each day (0.5-0.7 g/lb)",
  },
};

// Resolve the goal sentence for a given metric + profile context.
// Returns null if the metric has no known goal mapping (e.g., the
// competition placeholder set, or a tracking-only metric).
//
// `compTermPlural` substitutes into the Availability template - e.g.,
// "games" / "matches" / "meets" - so the wording matches the user's
// chosen competition term. Pass the registry's plural form; falls back
// to "games" when not provided.
export function resolveGoalText(
  metricId: string,
  profileKey: string,
  compTermPlural?: string,
): string | null {
  const staticTemplate = STATIC_GOALS[metricId];
  if (staticTemplate) {
    return staticTemplate.replace("{compTermPlural}", compTermPlural ?? "games");
  }
  const profileMap = PROFILE_GOALS[metricId];
  if (profileMap) {
    return profileMap[profileKey] ?? "[n]";
  }
  // Every other metric's goal is the athlete's own to set; goalGuidanceText
  // covers how to choose it.
  return null;
}

// Metrics whose goal guidance differs from the shared template below.
const GOAL_GUIDANCE: Record<string, string> = {
  distance:
    "Total distance may vary depending on the phase of your in-season or " +
    "off-season training. For example, your off-season distance may be lower " +
    "at times to promote recovery, and your pre-season distance will gradually " +
    "increase towards your goal peak distance. Look at your current numbers and " +
    "discuss your goals with a trusted support staff member (for example: " +
    "strength and conditioning coach) to enter an appropriate goal.",
  perceivedFatigue:
    "Your Perceived Fatigue may depend on several factors including your " +
    "current practice load, phase of competition or what is going on outside " +
    "of your sport. Ideally, adjusting your exercise load, sleep, diet or other " +
    "lifestyle factors can support lower Perceived Fatigue before a " +
    "competition, match or game. Look at your most recent ratings and discuss " +
    "your goals with a trusted support staff member (for example: dietician, " +
    "strength and conditioning coach, sports medicine) to enter an appropriate " +
    "goal, and understand this goal could change daily.",
  protein:
    "Protein recommendations are typically based on the number of grams (g) " +
    "you consume per kilogram (kg) of your bodyweight. General guidelines for " +
    "adults recommend above 0.8 g/kg/day. For athletes, higher intakes between " +
    "1.3-2.2 g/kg/day support muscle maintenance, performance, and injury " +
    "prevention. Goals should be set based upon your body size, dietary needs, " +
    "and demands of your sport. To convert your weight from lbs to kg, divide " +
    "your weight in lbs by 2.2. For example, if you weigh 150lbs, you will " +
    "divide 150 by 2.2 and get 68 kg. If you consumed 100 g of protein in a " +
    "day, you would have had 1.5 g/kg/day (100 g / 68 kg).",
  perceivedExertion:
    "Depending on your phase or stage of training, discuss exertion goals with " +
    "your coach or a trusted support staff member (for example: strength and " +
    "conditioning coach, athletic trainer). To prevent injury and performance " +
    "decline, it's important to understand that not every exercise bout will " +
    "be rated as 10.",
  sleepEfficiency:
    "Your Sleep Efficiency target should be tailored to your sport-specific " +
    "demands, performance goals, and individual health. Track your sleep for a " +
    "few days to measure sleep efficiency and discuss your goals with a trusted " +
    "support staff member (for example: strength and conditioning coach, " +
    "athletic trainer, team physician) to enter an appropriate goal. The general " +
    "recommendation for sleep efficiency is 85% or greater.",
};

function indefiniteArticle(word: string): "a" | "an" {
  return /^[aeiou]/i.test(word.trim()) ? "an" : "a";
}

// How to choose a goal, shown on the metric's info page and above the edit
// form's Goal field.
export function goalGuidanceText(
  metricId: string,
  athleteType: string,
  metricName: string,
): string {
  return (
    GOAL_GUIDANCE[metricId] ??
    `As ${indefiniteArticle(athleteType)} ${athleteType} athlete, ` +
      `your ${metricName} target should be tailored to your sport-specific ` +
      `demands, performance goals, and individual health. Look at your ` +
      `current numbers and discuss your goals with a trusted support staff ` +
      `member (for example: dietician, strength and conditioning coach, ` +
      `sports medicine) to enter an appropriate goal.`
  );
}

// Reference HEALTH_METRICS so a future "every health metric must
// have a goal mapping" assertion has a target. Currently used by
// MetricDetail only - competition metrics return null intentionally.
void HEALTH_METRICS;
