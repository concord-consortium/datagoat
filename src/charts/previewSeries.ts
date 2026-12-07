// Sample data and input helpers for the chart preview on the metric edit
// forms. The preview draws the goal and y-axis the user is typing over
// made-up data, so it must never show an error and its bars must not move
// while the goal changes.

import { hashSeed, randomFloat, seededRng } from "./randomValues";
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
export function previewRandomForCustomNumeric(
  yBottom: number,
  yTop: number,
  decimals?: number,
): (rng: () => number) => number {
  const span = yTop - yBottom;
  const low = yBottom + span * 0.4;
  const high = yBottom + span * 0.9;
  if (decimals === undefined) return (rng) => low + rng() * (high - low);
  return (rng) => randomFloat(rng, low, high, decimals);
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
// they are the right way round: top above bottom when `ascending`, top
// below bottom otherwise (an upside-down axis).
export function parseAxisPair(
  topText: string,
  bottomText: string,
  ascending: boolean,
): { top: number; bottom: number } | undefined {
  const top = parseOptionalNumber(topText);
  const bottom = parseOptionalNumber(bottomText);
  if (top === undefined || bottom === undefined) return undefined;
  if (ascending ? top <= bottom : top >= bottom) return undefined;
  return { top, bottom };
}
