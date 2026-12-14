import { isLaidOut, type AnchoredPopover } from "@concord-consortium/coachmarks";
import type { CoachScreen } from "./coachCardContent";
import { buildRingRect } from "./tourRingRects";
import { TOUR_STEPS } from "./tourSteps";

// Turns a screen's tour steps (tourSteps.ts) into the steps the coachmarks
// engine shows, for what is on screen right now.

export interface ResolvedTourStep {
  // The step's data-tour id. A paused tour is saved by this id.
  id: string;
  step: AnchoredPopover;
}

export function findTourTarget(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
}

const scrollArea = () => document.getElementById("main-content");

// The steps to drive, in order. A step is left out when:
// - its element isn't in the page, or isn't laid out (hidden);
// - it is first-visit only and this isn't the athlete's first visit.
// The steps hold live elements, not selectors, so the engine never waits
// for a target to appear.
export function resolveTourSteps(
  screen: CoachScreen,
  { firstVisit }: { firstVisit: boolean | undefined },
): ResolvedTourStep[] {
  const resolved: ResolvedTourStep[] = [];
  for (const def of TOUR_STEPS[screen]) {
    if (def.firstVisitOnly && firstVisit !== true) continue;
    const element = findTourTarget(def.target);
    if (!element || !isLaidOut(element)) continue;
    const alternate = def.alternate;
    const body =
      alternate && isOnScreen(findTourTarget(alternate.whenTarget)) ? alternate.body : def.body;
    const step: AnchoredPopover = { element, popover: { title: def.title, description: body } };
    if (def.ringRect) {
      step.ringRect = buildRingRect(def.ringRect, element, {
        boundary: scrollArea,
        findTarget: findTourTarget,
      });
    }
    resolved.push({ id: def.target, step });
  }
  return resolved;
}

function isOnScreen(el: HTMLElement | null): boolean {
  return !!el && isLaidOut(el);
}

// Where a paused tour picks up. `savedId` is the step the athlete was on.
// - If that step is still on screen, resume there.
// - Otherwise, resume at the first step on screen that comes after it in
//   the screen's full list; if there is none, at the last step on screen.
// Returns -1 when nothing is on screen.
export function findResumeIndex(
  screen: CoachScreen,
  resolved: ResolvedTourStep[],
  savedId: string,
): number {
  if (resolved.length === 0) return -1;
  const exact = resolved.findIndex((r) => r.id === savedId);
  if (exact >= 0) return exact;
  const order = TOUR_STEPS[screen].map((s) => s.target);
  const savedPos = order.indexOf(savedId);
  const after = resolved.findIndex((r) => order.indexOf(r.id) > savedPos);
  return after >= 0 ? after : resolved.length - 1;
}
