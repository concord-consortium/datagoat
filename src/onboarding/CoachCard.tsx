import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import ChevronRightIcon from "@/icons/chevron-right.svg?react";
import CloseIcon from "@/icons/close.svg?react";
import { CoachGoatBadge } from "./CoachGoatBadge";
import { coachCardText, type CoachScreen } from "./coachCardContent";
import { coachCardKey } from "./coachSession";
import { useCoachMark } from "./CoachMarkContext";
import { resolveTourSteps } from "./resolveTourSteps";
import { useCardGoat } from "./useCardGoat";
import common from "../components/common.module.css";
import css from "./CoachCard.module.css";

interface CoachCardProps {
  screen: CoachScreen;
  // Tighter 12px space below the card (Tracked Metrics Setup and the Log).
  tightBottom?: boolean;
  // Profile only: true shows the first-visit text. It comes from the
  // profile, not from the session's first-visit answer, so a finished
  // profile gets the returning text even during a first-visit session.
  onboarding?: boolean;
}

// The Goat-o-gram coach card at the top of a screen. It registers with
// CoachMarkContext while mounted, so the header's logo can open and close
// it. Render it where it stays mounted for the whole visit to the screen:
// every registration applies the opening rule again.
//
// "More" starts the screen's guided tour. It shows only while at least one
// tour step's target is on screen.
//
// The goat plays the card's opening move when the card opens, then idles.
// After ✕ it plays the closing move, which knocks the title, and the card
// closes when the move ends.
export function CoachCard({ screen, tightBottom, onboarding }: CoachCardProps) {
  const { register, unregister, openKey, closingKey, close, finishClose, firstVisit, startTour } =
    useCoachMark();
  const cardKey = coachCardKey(screen);
  const [instance] = useState(() => ({}));
  const domId = `coach-card-${screen}`;
  const headingId = `${domId}-heading`;
  const isOpen = openKey === cardKey;
  const closing = isOpen && closingKey === cardKey;

  useLayoutEffect(() => {
    register({ cardKey, screen, domId, instance });
    return () => unregister(cardKey);
  }, [cardKey, screen, domId, instance, register, unregister]);

  const hasTour = useHasTourSteps(isOpen, screen, firstVisit);
  const sectionRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const onClosed = useCallback(() => finishClose(cardKey), [finishClose, cardKey]);
  const goat = useCardGoat({ screen, cardKey, isOpen, closing, sectionRef, titleRef, onClosed });
  const [collapsing, setCollapsing] = useState(false);
  // Cancels the wait for the collapse to end. The tour must not start if the
  // card closed or the screen changed in the meantime: startTour() would
  // start whichever card is registered then.
  const cancelCollapseRef = useRef<(() => void) | null>(null);

  // A new opening never starts collapsed.
  useLayoutEffect(() => {
    if (!isOpen) setCollapsing(false);
    return () => {
      cancelCollapseRef.current?.();
      cancelCollapseRef.current = null;
    };
  }, [isOpen]);

  const onMore = () => {
    const card = sectionRef.current;
    if (!card || collapsing) return;
    // The goat finishes the move it is playing and starts nothing new. A
    // closing move stops and is undone.
    goat.stop();
    // Set first: under reduced motion the callback below runs at once, and
    // its reset must be the last write.
    setCollapsing(true);
    cancelCollapseRef.current = collapseCard(card, () => {
      cancelCollapseRef.current = null;
      // The steps are found again here, so the tour shows what is on
      // screen now. If nothing is, the card and its goat come back as they
      // were, unless ✕ was clicked before "More": then the card closes as
      // asked.
      if (!startTour()) {
        if (closing) {
          onClosed();
          return;
        }
        resetCollapse(card);
        setCollapsing(false);
        goat.resume();
      }
    });
  };

  if (!isOpen) return null;

  const { heading, body } = coachCardText(screen, onboarding === true);

  return (
    <section
      ref={sectionRef}
      id={domId}
      className={clsx(css.card, tightBottom && css.tightBottom)}
      aria-labelledby={headingId}
    >
      <CoachGoatBadge />
      <h2 ref={titleRef} id={headingId} className={css.title}>
        {heading}
      </h2>
      <p className={css.body}>{body}</p>
      {/* After the text, so screen readers read the title first; it is
          positioned at the top right. The skip link passes over it. */}
      <button
        type="button"
        className={css.close}
        aria-label="Dismiss tip"
        onClick={() => {
          if (!collapsing) close();
        }}
        data-skip-link-exclude
        data-coach-close
      >
        <CloseIcon />
      </button>
      {hasTour && (
        <div className={css.foot}>
          <button
            type="button"
            className={css.more}
            onClick={onMore}
            data-skip-link-exclude
            data-coach-more
          >
            More
            {/* Screen readers hear what "More" does. The visible word comes
                first, so the name still starts with it. */}
            <span className={common.visuallyHidden}>: take a guided tour of this screen</span>
            <ChevronRightIcon aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
}

// Whether the screen's tour has any step on screen, counted while the card
// is open. Several targets appear only after data loads, so it counts again
// when <main>'s content changes (at most once per frame).
function useHasTourSteps(
  isOpen: boolean,
  screen: CoachScreen,
  firstVisit: boolean | undefined,
): boolean {
  const [hasSteps, setHasSteps] = useState(false);
  const count = useCallback(
    () => setHasSteps(resolveTourSteps(screen, { firstVisit }).length > 0),
    [screen, firstVisit],
  );

  useLayoutEffect(() => {
    if (isOpen) count();
  }, [isOpen, count]);

  useEffect(() => {
    if (!isOpen) return;
    const main = document.getElementById("main-content");
    if (!main) return;
    let frame: number | null = null;
    const observer = new MutationObserver(() => {
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        count();
      });
    });
    observer.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [isOpen, count]);

  return hasSteps;
}

// How long the card takes to collapse before the tour starts (matches the
// .collapsing transition), plus a margin in case transitionend never fires.
const COLLAPSE_FALLBACK_MS = 480;

// Collapses the card (shrinks its height to 0), then calls onDone. Instant under
// reduced motion. Returns a function that stops onDone from being called.
function collapseCard(card: HTMLElement, onDone: () => void): () => void {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    card.removeEventListener("transitionend", onTransitionEnd);
    window.clearTimeout(timer);
    onDone();
  };
  const onTransitionEnd = (e: TransitionEvent) => {
    if (e.target === card && e.propertyName === "max-height") finish();
  };
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion) {
    onDone();
    return () => {};
  }
  // Fix the starting height, so max-height has something to shrink from.
  card.style.maxHeight = `${card.offsetHeight}px`;
  void card.offsetWidth;
  card.classList.add(css.collapsing);
  card.style.maxHeight = "0px";
  card.addEventListener("transitionend", onTransitionEnd);
  const timer = window.setTimeout(finish, COLLAPSE_FALLBACK_MS);
  return () => {
    done = true;
    card.removeEventListener("transitionend", onTransitionEnd);
    window.clearTimeout(timer);
  };
}

function resetCollapse(card: HTMLElement) {
  card.classList.remove(css.collapsing);
  card.style.maxHeight = "";
}
