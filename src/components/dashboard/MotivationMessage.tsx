import { Fragment, type ReactNode } from "react";
import { SUMMARY_TEMPLATE, WELCOME_TEMPLATE } from "../../data/motivationMessages";
import type { HeaderMessage } from "../../headerMessage/headerMessage";
import { useUser } from "../../contexts/UserContext";
import { SportsBallIcon } from "./SportsBallIcon";
import css from "./DashboardHeaderSlide.module.css";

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
  const template = message?.kind === "summary" ? SUMMARY_TEMPLATE : WELCOME_TEMPLATE;

  return (
    <span className={css.streakInner}>
      <span className={css.streakMsg}>{renderTemplate(template, name)}</span>
      {message?.kind === "summary" && (
        <span className={css.streakIcon}>
          <SportsBallIcon ball={message.ball} />
        </span>
      )}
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
