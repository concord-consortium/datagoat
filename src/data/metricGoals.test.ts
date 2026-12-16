import { describe, it, expect } from "vitest";
import { goalGuidanceText, resolveGoalText } from "./metricGoals";

describe("resolveGoalText", () => {
  it("substitutes {compTermPlural} into the availability template", () => {
    expect(resolveGoalText("availability", "Male/Endurance", "matches")).toBe(
      "to be available for more than 80% of your practices and matches",
    );
  });

  it("falls back to 'games' when compTermPlural is omitted", () => {
    expect(resolveGoalText("availability", "Male/Endurance")).toBe(
      "to be available for more than 80% of your practices and games",
    );
  });

  it("returns static goal text unchanged for metrics with no placeholder", () => {
    expect(resolveGoalText("sleepTime", "Female/Strength and Power")).toBe(
      "to get 7-9 hours of sleep every night",
    );
  });

  it("returns the mapped string for a known profile key", () => {
    expect(resolveGoalText("protein", "Male/Endurance")).toBe(
      "to get 1.3-1.6 g of protein per kg of body weight each day (0.6-0.7 g/lb)",
    );
  });

  it("renders the literal '[n]' placeholder for an unknown profile key", () => {
    expect(resolveGoalText("protein", "Non-binary/Endurance")).toBe("[n]");
  });

  it("has no recommended goal for lean mass or sleep efficiency", () => {
    expect(resolveGoalText("leanMass", "Male/Endurance")).toBeNull();
    expect(resolveGoalText("sleepEfficiency", "Male/Endurance")).toBeNull();
  });

  it("returns null for a metric id with no goal mapping", () => {
    expect(resolveGoalText("restingHeartRate", "Male/Endurance")).toBeNull();
  });
});

describe("goalGuidanceText", () => {
  it("renders the DataGoat guidance with 'an' before a vowel-initial athlete type", () => {
    expect(goalGuidanceText("leanMass", "Endurance", "Lean Mass")).toBe(
      "As an Endurance athlete, your Lean Mass target should be tailored " +
        "to your sport-specific demands, performance goals, and individual " +
        "health. Look at your current numbers and discuss your goals with " +
        "a trusted support staff member (for example: dietician, strength " +
        "and conditioning coach, sports medicine) to enter an appropriate " +
        "goal.",
    );
  });

  it("uses 'a' before a consonant-initial athlete type", () => {
    expect(goalGuidanceText("leanMass", "Strength and Power", "Lean Mass")).toMatch(
      /^As a Strength and Power athlete, your Lean Mass target/,
    );
  });

  it("substitutes the metric name verbatim so acronyms keep their casing", () => {
    expect(goalGuidanceText("vo2Max", "Endurance", "VO2 Max")).toContain(
      "your VO2 Max target",
    );
  });

  it("uses a metric's own guidance in place of the template", () => {
    expect(goalGuidanceText("distance", "Endurance", "Distance")).toMatch(
      /^Total distance may vary depending on the phase/,
    );
  });
});
