import { useLayoutEffect } from "react";
import clsx from "clsx";
import CloseIcon from "@/icons/close.svg?react";
import { CoachGoatBadge } from "./CoachGoatBadge";
import { coachCardText, type CoachScreen } from "./coachCardContent";
import { coachCardKey } from "./coachSession";
import { useCoachMark } from "./CoachMarkContext";
import css from "./CoachCard.module.css";

interface CoachCardProps {
  screen: CoachScreen;
  // The metric id on Metric Info, where the card is remembered per metric.
  instance?: string;
  // Tighter 12px space below the card (Tracked Metrics Setup and the Log).
  tightBottom?: boolean;
  // Extra 10px above the card, for a screen with less top padding (the Log).
  extraTop?: boolean;
}

// The Goat-o-gram coach card at the top of a screen. It registers with
// CoachMarkContext while mounted, so the header's logo can open and close
// it. Render it where it stays mounted for the whole visit to the screen:
// every registration applies the opening rule again.
export function CoachCard({ screen, instance, tightBottom, extraTop }: CoachCardProps) {
  const { register, unregister, openKey, firstVisit, close } = useCoachMark();
  const cardKey = coachCardKey(screen, instance);
  const domId = `coach-card-${screen}`;
  const headingId = `${domId}-heading`;

  useLayoutEffect(() => {
    register({ cardKey, screen, domId });
    return () => unregister(cardKey);
  }, [cardKey, screen, domId, register, unregister]);

  if (openKey !== cardKey) return null;

  const { heading, body } = coachCardText(screen, firstVisit === true);

  return (
    <section
      id={domId}
      className={clsx(css.card, tightBottom && css.tightBottom, extraTop && css.extraTop)}
      aria-labelledby={headingId}
    >
      <CoachGoatBadge />
      <button type="button" className={css.close} aria-label="Dismiss tip" onClick={close}>
        <CloseIcon />
      </button>
      <h2 id={headingId} className={css.title}>
        {heading}
      </h2>
      <p className={css.body}>{body}</p>
    </section>
  );
}
