import HelpIcon from "@/icons/help.svg?react";
import { isRegisteredCardOpen, useCoachMark } from "./CoachMarkContext";
import css from "./CoachLogoButton.module.css";

const datagoatLogo = "/icons/datagoat-logo-dashboard.svg";

interface CoachLogoButtonProps {
  // The header's own logo class, so the logo keeps its size and position.
  imgClassName: string;
}

// The header logo as a button that opens and closes the screen's coach card.
// The headers render it only while a card is registered; on other screens
// the logo stays a plain image.
export function CoachLogoButton({ imgClassName }: CoachLogoButtonProps) {
  const coach = useCoachMark();
  const open = isRegisteredCardOpen(coach);
  return (
    <button
      ref={coach.logoButtonRef}
      type="button"
      className={css.button}
      aria-label="Show tips for this screen"
      aria-expanded={open}
      // A closed card isn't in the page, so point at it only while it's open.
      aria-controls={open ? coach.registered?.domId : undefined}
      onClick={coach.activateFromLogo}
      data-skip-link-exclude
    >
      <img className={imgClassName} src={datagoatLogo} alt="" />
      <span className={css.badge} aria-hidden="true">
        <HelpIcon />
      </span>
    </button>
  );
}
