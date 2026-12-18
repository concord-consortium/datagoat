import { useEffect, useRef } from "react";
import { GoatRig } from "./goatRig";
import css from "./AnimatedGoat.module.css";

// The rig's goat, mounted into a span. It starts at the rest pose. The goat
// engine owns the span's content, so React renders the span empty and never
// touches what is inside it.
export function AnimatedGoat() {
  const hostRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const svg = GoatRig.mount(host);
    return () => {
      GoatRig.unmount(svg);
      host.innerHTML = "";
    };
  }, []);

  return <span ref={hostRef} className={css.goat} aria-hidden="true" />;
}
