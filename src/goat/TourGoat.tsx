import { useEffect, useRef } from "react";
import { AnimatedGoat } from "./AnimatedGoat";
import { attachTourGoat } from "./tourGoatDriver";
import css from "./TourGoat.module.css";

// The guided tour's goat: the coachmarks engine's `perch`. It renders in the
// library's own React root, so it hands its elements to tourGoatDriver.ts, which the
// tour code also uses.
export function TourGoat() {
  const ref = useRef<HTMLDivElement>(null);

  // Runs after AnimatedGoat has mounted the rig.
  useEffect(() => {
    const el = ref.current;
    const svg = el?.querySelector<SVGSVGElement>("svg.goat-svg");
    if (!el || !svg) return;
    return attachTourGoat(el, svg);
  }, []);

  return (
    <div ref={ref} className={css.goat}>
      <AnimatedGoat />
    </div>
  );
}
