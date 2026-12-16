import { useId } from "react";
import { getCompTermLowerLabel } from "../../data/competitionTerms";
import css from "./AvailabilityTree.module.css";
import type { HealthEntry } from "../../types/data";

type AvailabilityValue = HealthEntry["availability"];

export interface AvailabilityTreeProps {
  competitionTerm: string;
  value: AvailabilityValue;
  onChange: (next: AvailabilityValue) => void;
  labelledBy: string;
}

type Side = "practice" | "game";

// Two optional questions; a blank one means there was no such event that day.
// Answering also records the event as held, so older readers of the
// four-field tree still see a consistent entry.
export function AvailabilityTree({ competitionTerm, value, onChange, labelledBy }: AvailabilityTreeProps) {
  const reactId = useId();
  const gameLower = getCompTermLowerLabel(competitionTerm);
  const hintId = `${reactId}-hint`;

  // Both events recorded as not held: the day is logged with no reading.
  const restDay = value.practiceHeld === false && value.gameHeld === false;

  function answer(side: Side, participated: boolean) {
    const held = side === "practice" ? value.practiceHeld : value.gameHeld;
    const current = side === "practice" ? value.practiceParticipation : value.gameParticipation;
    // Radios can't be unchecked, so clicking the chosen answer again clears it.
    const clear = held === true && current === participated;
    const other: Side = side === "practice" ? "game" : "practice";
    onChange({
      ...value,
      ...(restDay ? { [`${other}Held`]: undefined } : {}),
      [`${side}Held`]: clear ? undefined : true,
      [`${side}Participation`]: clear ? undefined : participated,
    });
  }

  function toggleRestDay() {
    const held = restDay ? undefined : false;
    onChange({
      ...value,
      practiceHeld: held,
      practiceParticipation: undefined,
      gameHeld: held,
      gameParticipation: undefined,
    });
  }

  const questions: Array<{ side: Side; text: string }> = [
    { side: "practice", text: "If there was a practice, did you participate?" },
    { side: "game", text: `If there was a ${gameLower}, did you participate?` },
  ];

  return (
    <div className={css.availGroup} role="group" aria-labelledby={labelledBy} aria-describedby={hintId}>
      {questions.map(({ side, text }) => {
        const promptId = `${reactId}-${side}`;
        const held = side === "practice" ? value.practiceHeld : value.gameHeld;
        const participated = side === "practice" ? value.practiceParticipation : value.gameParticipation;
        return (
          <div key={side} className={css.availOption} role="radiogroup" aria-labelledby={promptId}>
            <span id={promptId} className={css.availSubPrompt}>
              {text}
            </span>
            <div className={css.availRow} data-side-anchor={side}>
              {[true, false].map((p) => (
                <label key={String(p)} className={css.availYnLabel}>
                  <input
                    type="radio"
                    className={css.availRadio}
                    name={promptId}
                    value={p ? "yes" : "no"}
                    checked={held === true && participated === p}
                    onClick={() => answer(side, p)}
                    readOnly
                  />{" "}
                  {p ? "Y" : "N"}
                </label>
              ))}
            </div>
          </div>
        );
      })}
      <p id={hintId} className={css.availHint}>
        To clear an answer, select it again.
      </p>
      <label className={css.availYnLabel}>
        <input
          type="checkbox"
          className={css.availCheck}
          checked={restDay}
          onChange={toggleRestDay}
        />{" "}
        No practice or {gameLower} today
      </label>
    </div>
  );
}
