import type { CoachScreen } from "../onboarding/coachCardContent";

// Each coach card's goat moves, from the spec sheet's Onboarding tab.
// Values use the move list grammar (see parseSeq in coachGoat.ts): move
// names, waits such as "1s", and "flip". "random" closes with randomCloser():
// a jump, then a headbutt, or a flip and a buck.
export const CARD_MOVES: Record<CoachScreen, { opening: string; closing: string }> = {
  profile: { opening: "pronk1 1s pronk3", closing: "random" },
  trackedMetricsSetup: { opening: "flehmen3", closing: "random" },
  dashboard: { opening: "yes2", closing: "random" },
  log: { opening: "rear3", closing: "random" },
  metricInfo: { opening: "excited3", closing: "random" },
  editMetric: { opening: "yes3", closing: "random" },
  addMetric: { opening: "backflip", closing: "random" },
};
