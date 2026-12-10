import CoachGoat from "@/icons/coach-goat.svg?react";
import css from "./CoachGoatBadge.module.css";

// A still goat in the brand-red circle. The animated goat will replace this
// component and its styles.
export function CoachGoatBadge() {
  return (
    <span className={css.badge} aria-hidden="true">
      <CoachGoat className={css.goat} />
    </span>
  );
}
