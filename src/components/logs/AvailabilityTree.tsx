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

  function answer(side: Side, participated: boolean) {
    const held = side === "practice" ? value.practiceHeld : value.gameHeld;
    const current = side === "practice" ? value.practiceParticipation : value.gameParticipation;
    // Radios can't be unchecked, so clicking the chosen answer again clears it.
    const clear = held === true && current === participated;
    onChange({
      ...value,
      [`${side}Held`]: clear ? undefined : true,
      [`${side}Participation`]: clear ? undefined : participated,
    });
  }

  const questions: Array<{ side: Side; text: string }> = [
    { side: "practice", text: "If there was a practice, did you participate?" },
    { side: "game", text: `If there was a ${gameLower}, did you participate?` },
  ];

  return (
    <div className={css.availGroup} role="group" aria-labelledby={labelledBy}>
      {questions.map(({ side, text }) => {
        const promptId = `${reactId}-${side}`;
        const held = side === "practice" ? value.practiceHeld : value.gameHeld;
        const participated = side === "practice" ? value.practiceParticipation : value.gameParticipation;
        return (
          <div key={side} className={css.availOption} role="radiogroup" aria-labelledby={promptId}>
            <span id={promptId} className={css.availSubPrompt}>
              {text}
            </span>
            <div className={css.availRow}>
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
    </div>
  );
}
