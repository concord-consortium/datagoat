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
  // Profile only: true shows the first-visit text. It comes from the
  // profile, not from the session's first-visit answer, so a finished
  // profile gets the returning text even during a first-visit session.
  onboarding?: boolean;
}

// The Goat-o-gram coach card at the top of a screen. It registers with
// CoachMarkContext while mounted, so the header's logo can open and close
// it. Render it where it stays mounted for the whole visit to the screen:
// every registration applies the opening rule again.
export function CoachCard({ screen, instance, tightBottom, onboarding }: CoachCardProps) {
  const { register, unregister, openKey, close } = useCoachMark();
  const cardKey = coachCardKey(screen, instance);
  const domId = `coach-card-${screen}`;
  const headingId = `${domId}-heading`;

  useLayoutEffect(() => {
    register({ cardKey, screen, domId });
    return () => unregister(cardKey);
  }, [cardKey, screen, domId, register, unregister]);

  if (openKey !== cardKey) return null;

  const { heading, body } = coachCardText(screen, onboarding === true);

  return (
    <section
      id={domId}
      className={clsx(css.card, tightBottom && css.tightBottom)}
      aria-labelledby={headingId}
    >
      <CoachGoatBadge />
      <h2 id={headingId} className={css.title}>
        {heading}
      </h2>
      <p className={css.body}>{body}</p>
      {/* After the text, so screen readers read the title first; it is
          positioned at the top right. The skip link passes over it. */}
      <button
        type="button"
        className={css.close}
        aria-label="Dismiss tip"
        onClick={close}
        data-skip-link-exclude
      >
        <CloseIcon />
      </button>
    </section>
  );
}
