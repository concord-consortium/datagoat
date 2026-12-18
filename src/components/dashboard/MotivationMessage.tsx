import { Fragment, type ComponentType, type ReactNode, type SVGProps } from "react";
import StreakIcon from "@/icons/motivation-streak.svg?react";
import PbIcon from "@/icons/motivation-pb.svg?react";
import ComebackIcon from "@/icons/motivation-comeback.svg?react";
import PbClockIcon from "@/icons/motivation-pb-clock.svg?react";
import TrophyIcon from "@/icons/motivation-trophy.svg?react";
import ScoreboardIcon from "@/icons/motivation-scoreboard.svg?react";
import { MESSAGE_TEMPLATES } from "../../data/motivationMessages";
import type { HeaderMessage } from "../../headerMessage/headerMessage";
import type { RuleMessage } from "../../headerMessage/messageRules";
import { useUser } from "../../contexts/UserContext";
import { SportsBallIcon } from "./SportsBallIcon";
import css from "./DashboardHeaderSlide.module.css";

const RULE_ICONS: Record<RuleMessage["kind"], ComponentType<SVGProps<SVGSVGElement>>> = {
  comeback: ComebackIcon,
  pb: PbIcon,
  timePb: PbClockIcon,
  bigWin: TrophyIcon,
  scoreboard: ScoreboardIcon,
  streak: StreakIcon,
};

interface MotivationMessageProps {
  // Null until the day's message is chosen.
  message: HeaderMessage | null;
}

// Nickname, else the first word of the full name, else a visible placeholder
// so a half-finished profile never shows "undefined".
function getMotivationName(nickname: string | undefined, fullName: string | undefined): string {
  if (nickname && nickname.trim()) return nickname.trim();
  if (fullName && fullName.trim()) return fullName.trim().split(" ")[0];
  return "(name)";
}

export function MotivationMessage({ message }: MotivationMessageProps) {
  const { loadState } = useUser();
  const profile = loadState.status === "loaded" ? loadState.profile : null;
  const name = getMotivationName(profile?.nickname, profile?.fullName);
  const shown = message ?? { kind: "welcome" as const };
  const template =
    shown.kind === "streak" ? MESSAGE_TEMPLATES.streak.replace("{days}", String(shown.days)) : MESSAGE_TEMPLATES[shown.kind];
  const RuleIcon = shown.kind === "summary" || shown.kind === "welcome" ? null : RULE_ICONS[shown.kind];

  return (
    <span className={css.streakInner}>
      <span className={css.streakMsg}>{renderTemplate(template, name)}</span>
      {shown.kind === "summary" ? (
        <span className={css.streakIcon}>
          <SportsBallIcon ball={shown.ball} />
        </span>
      ) : RuleIcon ? (
        <span className={css.streakIcon}>
          <RuleIcon />
        </span>
      ) : null}
    </span>
  );
}

// The name is any Firestore string, so it is placed as a text node, never as
// HTML; <br> is the only markup a template carries.
function renderTemplate(template: string, name: string): ReactNode {
  return template.split("<br>").map((line, lineIdx, lines) => (
    <Fragment key={lineIdx}>
      {line.split("{name}").map((piece, pieceIdx, pieces) => (
        <Fragment key={pieceIdx}>
          {piece}
          {pieceIdx < pieces.length - 1 ? name : null}
        </Fragment>
      ))}
      {lineIdx < lines.length - 1 ? <br /> : null}
    </Fragment>
  ));
}
