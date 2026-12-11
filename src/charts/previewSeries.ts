// Sample data and input helpers for the chart preview on the metric edit
// forms. The preview draws the goal and y-axis the user is typing over
// made-up data, so it must never show an error and its bars must not move
// while the goal changes.

import { hashSeed, seededRng } from "./randomValues";
import { isoAtDaysAgo } from "../utils/dates";

// One value per day for the last `rangeDays` days, ending today. Unlike
// generateDemoSeries, the seed is fixed (no per-session part) and no day
// is left empty, so the same inputs always give the same bars.
export function generatePreviewSeries(
  random: (rng: () => number) => number,
  rangeDays: number,
  seedKey: string,
): Array<{ date: string; value: number }> {
  const out: Array<{ date: string; value: number }> = [];
  for (let i = rangeDays - 1; i >= 0; i--) {
    const rng = seededRng(hashSeed(`preview:${seedKey}:${i}`));
    out.push({ date: isoAtDaysAgo(i), value: random(rng) });
  }
  return out;
}

// Values from 40% to 90% of the way from the y-axis bottom to the top,
// rounded to `decimals`. Used for custom numeric metrics, which have no
// known typical range. Leave `decimals` out for time metrics: their
// decimals are for seconds, and the time formatter rounds the value.
// If rounding moves a value out of the 40-90% band, the value is not
// rounded. For example, with an axis from 0.1 to 0.2 and 0 decimals,
// rounding would make every value 0, below the axis.
export function previewRandomForCustomNumeric(
  yBottom: number,
  yTop: number,
  decimals?: number,
): (rng: () => number) => number {
  const span = yTop - yBottom;
  const low = yBottom + span * 0.4;
  const high = yBottom + span * 0.9;
  const bandMin = Math.min(low, high);
  const bandMax = Math.max(low, high);
  return (rng) => {
    const value = low + rng() * (high - low);
    if (decimals === undefined) return value;
    const factor = 10 ** decimals;
    const rounded = Math.round(value * factor) / factor;
    return rounded >= bandMin && rounded <= bandMax ? rounded : value;
  };
}

// The number typed in a field, or undefined when the field is blank or
// not a number. Checks the text first, because Number("") and
// Number("  ") are 0, not "no value".
export function parseOptionalNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === "") return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

// The typed y-axis pair, or undefined unless both fields hold numbers and
// they are the right way around: top above bottom when `ascending`, top
// below bottom otherwise (an upside-down axis). A pair too far apart to
// subtract (for example 1e308 and -1e308) is rejected too.
export function parseAxisPair(
  topText: string,
  bottomText: string,
  ascending: boolean,
): { top: number; bottom: number } | undefined {
  const top = parseOptionalNumber(topText);
  const bottom = parseOptionalNumber(bottomText);
  if (top === undefined || bottom === undefined) return undefined;
  if (ascending ? top <= bottom : top >= bottom) return undefined;
  if (!Number.isFinite(top - bottom)) return undefined;
  return { top, bottom };
}

export const HERO_NAME_MAX = 40;

// The hero typed on an edit form: undefined when both fields are blank,
// otherwise both are required. Throws the message to show the user.
export function parseHeroGoal(
  nameText: string,
  valueText: string,
): { heroName: string; heroGoalRaw: number } | undefined {
  const heroName = nameText.trim();
  const valueBlank = valueText.trim() === "";
  if (!heroName && valueBlank) return undefined;
  if (!heroName) throw new Error("Add the hero's name.");
  if (valueBlank) throw new Error("Add the hero's goal.");
  const heroGoalRaw = parseOptionalNumber(valueText);
  if (heroGoalRaw === undefined) throw new Error("Hero goal must be a number.");
  return { heroName, heroGoalRaw };
}
