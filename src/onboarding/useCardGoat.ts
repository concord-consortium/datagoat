import { useCallback, useEffect, useMemo, type RefObject } from "react";
import { CARD_MOVES } from "../goat/cardMoves";
import { abort, drive, enter, exit, type CardSubject } from "../goat/coachGoat";
import type { CoachScreen } from "./coachCardContent";
import css from "./CoachCard.module.css";

interface CardGoatOptions {
  screen: CoachScreen;
  cardKey: string;
  isOpen: boolean;
  // The goat is playing the card's closing move.
  closing: boolean;
  sectionRef: RefObject<HTMLElement | null>;
  // The card's title, which the closing strike knocks.
  titleRef: RefObject<HTMLElement | null>;
  // Called when the closing move ends (or there is none to play).
  onClosed: () => void;
}

// Drives the goat on a coach card: the opening move and idle while the card
// is open, and the closing move while it is closing. Returns stop(), which
// stops the goat at once (for "More"), and resume(), which starts its idle
// again with no opening move (for a card that comes back after "More").
export function useCardGoat({
  screen,
  cardKey,
  isOpen,
  closing,
  sectionRef,
  titleRef,
  onClosed,
}: CardGoatOptions): { stop: () => void; resume: () => void } {
  const subject = useMemo<CardSubject>(
    () => ({
      key: `coach-card:${cardKey}`,
      // The rig's own SVG, mounted by AnimatedGoat.
      svg: () => sectionRef.current?.querySelector<SVGSVGElement>("svg.goat-svg") ?? null,
      live: () => sectionRef.current?.isConnected ?? false,
      setLeaping: (on) => sectionRef.current?.classList.toggle(css.leaping, on),
    }),
    [cardKey, sectionRef],
  );

  // The card renders only while open, so this runs once AnimatedGoat has
  // mounted the rig.
  useEffect(() => {
    if (!isOpen) return;
    enter(subject, { opening: CARD_MOVES[screen].opening });
    return () => abort(subject);
  }, [isOpen, subject, screen]);

  useEffect(() => {
    if (!closing) return;
    const title = titleRef.current;
    const knock = title ? { target: title, knocked: css.knocked, soft: css.soft } : undefined;
    if (!exit(subject, { closing: CARD_MOVES[screen].closing, knock }, onClosed)) onClosed();
    return () => abort(subject);
  }, [closing, subject, screen, titleRef, onClosed]);

  const stop = useCallback(() => abort(subject), [subject]);
  const resume = useCallback(
    () => drive({ key: subject.key, svg: subject.svg, live: subject.live }),
    [subject],
  );
  return { stop, resume };
}
