import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { useAuth } from "../contexts/AuthContext";
import { useUser } from "../contexts/UserContext";
import type { CoachScreen } from "./coachCardContent";
import {
  clearClosed,
  clearPausedTour,
  decideFirstVisit,
  getPausedTour,
  isClosed,
  markClosed,
  markTourPaused,
} from "./coachSession";
import { findResumeIndex, resolveTourSteps } from "./resolveTourSteps";
import { useGuidedTour, type TourEnding } from "./useGuidedTour";

// Shared state for the Goat-o-gram coach cards.
//
// Each screen that has a card renders <CoachCard>, which registers itself
// here when it mounts. The header reads the registration to decide whether
// the logo is a plain image or the "?" button that opens and closes the card.
// So the list of screens with cards lives in the screens, not in the header.
//
// Opening rule: on the athlete's first visit (see coachSession), a card opens
// on its own unless they closed it earlier in this session. Otherwise it
// starts closed, and the logo opens it.
//
// Guided tours: the card's "More" starts the screen's tour (startTour). A
// tour closed partway through is saved as paused, and the logo resumes it
// before it opens the card.

export interface CoachCardRegistration {
  // The screen, plus the metric id on Metric Info (see coachCardKey).
  cardKey: string;
  screen: CoachScreen;
  // The card's DOM id, for the logo button's aria-controls.
  domId: string;
}

export interface CoachMarkContextValue {
  registered: CoachCardRegistration | null;
  // The key of the open card, or null. A card is open only when this equals
  // its own key, so an earlier screen's open state never shows on the next.
  openKey: string | null;
  // undefined until the profile has loaded once in this session.
  firstVisit: boolean | undefined;
  register: (card: CoachCardRegistration) => void;
  unregister: (cardKey: string) => void;
  isTourOpen: boolean;
  // Starts the registered card's tour and hides the card (without recording
  // it as closed). With a step id, resumes there (see findResumeIndex).
  // Returns false, and does nothing, when no step is on screen.
  startTour: (fromStepId?: string) => boolean;
  // The logo's one entry point. It resumes a paused tour, or toggles the
  // card.
  activateFromLogo: () => void;
  // The card's ✕.
  close: () => void;
  logoButtonRef: RefObject<HTMLButtonElement | null>;
}

// Outside a provider (component tests that render a screen on its own),
// no card is registered and nothing opens.
const NO_COACH: CoachMarkContextValue = {
  registered: null,
  openKey: null,
  firstVisit: undefined,
  register: () => {},
  unregister: () => {},
  isTourOpen: false,
  startTour: () => false,
  activateFromLogo: () => {},
  close: () => {},
  logoButtonRef: { current: null },
};

// Exported for test helpers (src/test/coachCards.tsx); app code uses
// CoachMarkProvider and useCoachMark.
export const CoachMarkContext = createContext<CoachMarkContextValue>(NO_COACH);

export function CoachMarkProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { loadState } = useUser();
  const uid = user?.uid ?? null;
  const firstVisit = uid ? decideFirstVisit(uid, loadState) : undefined;

  const [registered, setRegistered] = useState<CoachCardRegistration | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const logoButtonRef = useRef<HTMLButtonElement | null>(null);
  const tour = useGuidedTour();

  // register() runs in a card's layout effect, which can run before this
  // provider re-renders, so it reads the latest values through refs.
  const registeredRef = useRef<CoachCardRegistration | null>(null);
  const firstVisitRef = useRef(firstVisit);
  const uidRef = useRef(uid);
  firstVisitRef.current = firstVisit;
  uidRef.current = uid;

  const shouldOpen = useCallback((cardKey: string): boolean => {
    const currentUid = uidRef.current;
    return firstVisitRef.current === true && !!currentUid && !isClosed(currentUid, cardKey);
  }, []);

  const register = useCallback(
    (card: CoachCardRegistration) => {
      registeredRef.current = card;
      setRegistered(card);
      // Apply the opening rule on every registration, even for the key that
      // was registered before (returning to a screen). Never reuse an old
      // openKey.
      setOpenKey(shouldOpen(card.cardKey) ? card.cardKey : null);
    },
    [shouldOpen],
  );

  // The card key of the open tour, so leaving its screen can end it.
  const tourCardKeyRef = useRef<string | null>(null);
  const leaveTour = tour.leave;

  const unregister = useCallback((cardKey: string) => {
    // A tour doesn't outlive its screen. It is saved as paused.
    if (tourCardKeyRef.current === cardKey) leaveTour();
    // The next screen's card may have registered already; leave it alone.
    if (registeredRef.current?.cardKey === cardKey) {
      registeredRef.current = null;
      setRegistered(null);
    }
    // No open state outlives its card. This isn't a close, so nothing is
    // recorded.
    setOpenKey((key) => (key === cardKey ? null : key));
  }, [leaveTour]);

  // Apply the opening rule again when the first-visit answer is decided
  // (or the athlete changes) while a card is registered. For the same
  // athlete, only open: a card opened from the logo before the answer
  // arrived stays open.
  const effectUidRef = useRef(uid);
  useLayoutEffect(() => {
    const sameAthlete = effectUidRef.current === uid;
    effectUidRef.current = uid;
    const card = registeredRef.current;
    if (!card) return;
    if (shouldOpen(card.cardKey)) setOpenKey(card.cardKey);
    else if (!sameAthlete) setOpenKey(null);
  }, [firstVisit, uid, shouldOpen]);

  // Back on the first step: show the card again at the top of the screen,
  // and move focus to its "More" button (or ✕).
  const reopenCardAfterTour = useCallback((card: CoachCardRegistration) => {
    if (registeredRef.current?.cardKey !== card.cardKey) return;
    setOpenKey(card.cardKey);
    const main = document.getElementById("main-content");
    if (main) main.scrollTop = 0;
    // The card renders on the next commit.
    requestAnimationFrame(() => {
      const el = document.getElementById(card.domId);
      const target =
        el?.querySelector<HTMLElement>("[data-coach-more]") ??
        el?.querySelector<HTMLElement>("[data-coach-close]");
      target?.focus();
    });
  }, []);

  const startGuidedTour = tour.start;
  const startTour = useCallback(
    (fromStepId?: string): boolean => {
      const card = registeredRef.current;
      if (!card) return false;
      const steps = resolveTourSteps(card.screen, { firstVisit: firstVisitRef.current });
      const index = fromStepId ? findResumeIndex(card.screen, steps, fromStepId) : 0;
      // Nothing on screen: change nothing, so the card can come back.
      if (steps.length === 0 || index < 0) return false;
      // Hidden, not closed: the opening rule still applies on the next visit.
      setOpenKey(null);
      tourCardKeyRef.current = card.cardKey;
      const onEnd = (ending: TourEnding, stepId: string) => {
        tourCardKeyRef.current = null;
        const currentUid = uidRef.current;
        if (ending === "paused" || ending === "left") {
          if (currentUid) markTourPaused(currentUid, card.cardKey, stepId);
        } else if (currentUid) {
          clearPausedTour(currentUid, card.cardKey);
        }
        if (ending === "back") {
          reopenCardAfterTour(card);
        } else if (ending !== "left") {
          // The control that started the tour is gone; the logo is where
          // the tour can be found again.
          logoButtonRef.current?.focus();
        }
      };
      // A tour started from "More" fades in; a resumed one just appears.
      startGuidedTour(steps, index, onEnd, { entrance: !fromStepId });
      return true;
    },
    [startGuidedTour, reopenCardAfterTour],
  );

  const activateFromLogo = useCallback(() => {
    const card = registeredRef.current;
    if (!card) return;
    // A tour closed partway through picks up where it was left.
    const pausedStep = uid ? getPausedTour(uid, card.cardKey) : null;
    if (pausedStep) {
      if (startTour(pausedStep)) return;
      // None of its steps are on screen any more.
      if (uid) clearPausedTour(uid, card.cardKey);
    }
    if (openKey === card.cardKey) {
      if (uid) markClosed(uid, card.cardKey);
      setOpenKey(null);
      return;
    }
    // Reopening clears the closed record, so on a first visit the card
    // appears on its own again until it's closed again.
    if (uid) clearClosed(uid, card.cardKey);
    setOpenKey(card.cardKey);
    // The card is always first on the screen; bring it into view.
    const main = document.getElementById("main-content");
    if (main) main.scrollTop = 0;
  }, [openKey, uid, startTour]);

  const close = useCallback(() => {
    const card = registeredRef.current;
    if (!card) return;
    if (uid) markClosed(uid, card.cardKey);
    setOpenKey(null);
    // ✕ is removed with the card; move focus to the logo so it isn't lost.
    logoButtonRef.current?.focus();
  }, [uid]);

  const value = useMemo<CoachMarkContextValue>(
    () => ({
      registered,
      openKey,
      firstVisit,
      register,
      unregister,
      isTourOpen: tour.isOpen,
      startTour,
      activateFromLogo,
      close,
      logoButtonRef,
    }),
    [
      registered,
      openKey,
      firstVisit,
      register,
      unregister,
      tour.isOpen,
      startTour,
      activateFromLogo,
      close,
    ],
  );

  return <CoachMarkContext.Provider value={value}>{children}</CoachMarkContext.Provider>;
}

export function useCoachMark(): CoachMarkContextValue {
  return useContext(CoachMarkContext);
}

// True when the screen's registered card is open.
export function isRegisteredCardOpen(ctx: CoachMarkContextValue): boolean {
  return ctx.registered !== null && ctx.openKey === ctx.registered.cardKey;
}

// True when the screen's card or its tour is open. The logo uses this for
// aria-expanded and the "?" badge color.
export function isCoachExpanded(ctx: CoachMarkContextValue): boolean {
  return isRegisteredCardOpen(ctx) || (ctx.registered !== null && ctx.isTourOpen);
}
