import HelpIcon from "@/icons/help.svg?react";
import { isCoachExpanded, isRegisteredCardOpen, useCoachMark } from "./CoachMarkContext";
import css from "./CoachLogoButton.module.css";

const datagoatLogo = "/icons/datagoat-logo-dashboard.svg";

interface CoachLogoButtonProps {
  // The header's own logo class, so the logo keeps its size and position.
  imgClassName: string;
}

// The header logo as a button that opens and closes the screen's coach card,
// or resumes its paused tour. It shows as expanded while the card or the
// tour is open.
export function CoachLogoButton({ imgClassName }: CoachLogoButtonProps) {
  const coach = useCoachMark();
  const open = isRegisteredCardOpen(coach);
  const expanded = isCoachExpanded(coach);
  return (
    <button
      ref={coach.logoButtonRef}
      type="button"
      className={css.button}
      aria-label="Tips for this screen"
      aria-expanded={expanded}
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
