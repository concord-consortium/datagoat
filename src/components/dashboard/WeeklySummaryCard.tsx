import { useEffect, useRef } from "react";
import CloseIcon from "@/icons/close.svg?react";
import type { SportsBall } from "../../data/motivationMessages";
import type { WeeklySummary } from "../../headerMessage/weeklySummary";
import { SportsBallIcon } from "./SportsBallIcon";
import css from "./WeeklySummaryCard.module.css";

interface WeeklySummaryCardProps {
  id: string;
  summary: WeeklySummary;
  ball: SportsBall;
  // True when the athlete opened it; an automatic open must not steal focus.
  focusOnOpen: boolean;
  onClose: () => void;
}

export function WeeklySummaryCard({ id, summary, ball, focusOnOpen, onClose }: WeeklySummaryCardProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = `${id}-heading`;

  useEffect(() => {
    if (focusOnOpen) headingRef.current?.focus();
  }, [focusOnOpen]);

  return (
    <section id={id} className={css.card} aria-labelledby={headingId}>
      <SportsBallIcon ball={ball} className={css.ball} />
      <h2 id={headingId} ref={headingRef} tabIndex={-1} className={css.heading}>
        Your week in review
      </h2>
      <ul className={css.lines}>
        {summary.lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <button
        type="button"
        className={css.close}
        aria-label="Close week in review"
        onClick={onClose}
        data-skip-link-exclude
      >
        <CloseIcon />
      </button>
    </section>
  );
}
