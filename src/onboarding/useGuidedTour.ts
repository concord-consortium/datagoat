import { useCallback, useEffect, useRef, useState } from "react";
import {
  createCoachmarksEngine,
  type EngineHandle,
  type EngineOptions,
} from "@concord-consortium/coachmarks";
// The guided tours' styles must load after the library's own base styles,
// which the import above brings in: both set the same values, and the later
// one wins.
import "@concord-consortium/coachmarks/styles/datagoat.css";
import { useOverlayRegister } from "../contexts/OverlayContext";
import type { ResolvedTourStep } from "./resolveTourSteps";
import { SPOTLIGHT_PADDING } from "./tourRingRects";
import { CARD_GAP, cancelTourScroll, scrollToTourTarget, tourTopPadding } from "./tourScroll";

// Runs one guided tour at a time with the coachmarks engine. CoachMarkContext
// decides which steps to show and what each ending means for the coach card;
// this hook owns the engine and what must be undone when a tour ends.

const scrollArea = () => document.getElementById("main-content");

// The engine options every tour uses. DGT-108 adds the goat here (`perch`).
export function tourEngineOptions(main: HTMLElement | null): EngineOptions {
  return {
    showProgress: true,
    progressStyle: "dots",
    progressText: "Step {{current}} of {{total}}",
    showPreviousOnFirstStep: true,
    prevBtnText: "Back",
    nextBtnText: "Next",
    doneBtnText: "Done",
    closeBtnAriaLabel: "Close tour",
    layout: "full-width",
    boundary: scrollArea,
    // Keeps the card below sticky chrome (the Log's date navigator). The
    // scroll math uses the same gap.
    fullWidth: { gap: CARD_GAP, topPadding: tourTopPadding(main) },
    spotlight: { padding: SPOTLIGHT_PADDING, radius: 10 },
    blockPage: true,
    draggable: false,
    allowKeyboardControl: true,
    // The dialog takes focus, so screen readers read the step first.
    initialFocus: "popover",
    scrollToTarget: scrollToTourTarget,
  };
}

// How a tour ended:
// - finished: Done, or Close / Escape on the last step;
// - paused: Close / Escape before the last step, or the target went away;
// - left: the screen went away mid-tour (counts as paused);
// - back: Back on the first step.
export type TourEnding = "finished" | "paused" | "left" | "back";

export interface TourStartOptions {
  // Fade the first step in and rise it into place. Used when the tour starts
  // from the card's "More" button, not when a paused tour resumes.
  entrance?: boolean;
}

export interface TourEndHandler {
  // `stepId` is the data-tour id of the step that was showing.
  (ending: TourEnding, stepId: string): void;
}

interface RunningTour {
  engine: EngineHandle;
  end: (ending: TourEnding) => void;
}

export function useGuidedTour() {
  const registerOverlay = useOverlayRegister();
  const tourRef = useRef<RunningTour | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const start = useCallback(
    (
      steps: ResolvedTourStep[],
      startIndex: number,
      onEnd: TourEndHandler,
      { entrance = false }: TourStartOptions = {},
    ) => {
      tourRef.current?.end("left");
      const main = scrollArea();
      // The tour does the scrolling while it is open.
      const prevOverflow = main?.style.overflow ?? "";
      if (main) main.style.overflow = "hidden";
      const unregisterOverlay = registerOverlay();
      let current = startIndex;
      let ending: TourEnding | null = null;

      const engine = createCoachmarksEngine({
        ...tourEngineOptions(main),
        entrance,
        onHighlightStarted: (_el, _step, { state }) => {
          current = state.activeIndex;
        },
        onCancelRequested: () => {
          end(current >= steps.length - 1 ? "finished" : "paused");
        },
        onPreviousFromFirstStep: () => end("back"),
        onDestroyed: () => {
          // Stop the tour's scroll before <main> can scroll on its own again.
          cancelTourScroll();
          if (main) main.style.overflow = prevOverflow;
          unregisterOverlay();
          if (tourRef.current?.engine === engine) tourRef.current = null;
          setIsOpen(false);
          // Done is the only ending the engine starts itself.
          onEnd(ending ?? "finished", steps[current].id);
        },
      });

      function end(how: TourEnding) {
        if (ending) return;
        ending = how;
        engine.destroy();
      }

      tourRef.current = { engine, end };
      setIsOpen(true);
      engine.drive(steps.map((s) => s.step));
      if (startIndex > 0) engine.moveTo(startIndex);
    },
    [registerOverlay],
  );

  // Ends the open tour, if any, as if the screen went away.
  const leave = useCallback(() => {
    tourRef.current?.end("left");
  }, []);

  // Don't leave a tour (and a blocked page) behind when the app unmounts.
  useEffect(() => () => tourRef.current?.end("left"), []);

  return { isOpen, start, leave };
}
