import { AnimatedGoat } from "@/goat/AnimatedGoat";
import css from "./CoachGoatBadge.module.css";

// The animated goat in the brand-red circle.
export function CoachGoatBadge() {
  return (
    <span className={css.badge} aria-hidden="true">
      <AnimatedGoat />
    </span>
  );
}
