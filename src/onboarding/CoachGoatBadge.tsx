import CoachGoat from "@/icons/coach-goat.svg?react";
import css from "./CoachGoatBadge.module.css";

// A still goat in the brand-red circle. DGT-108 replaces this component
// with the animated goat.
export function CoachGoatBadge() {
  return (
    <span className={css.badge} aria-hidden="true">
      <CoachGoat className={css.goat} />
    </span>
  );
}
