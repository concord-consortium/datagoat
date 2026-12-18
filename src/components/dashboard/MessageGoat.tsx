import { useEffect, useRef, useState, useSyncExternalStore, type AnimationEvent, type RefObject } from "react";
import clsx from "clsx";
import { AnimatedGoat } from "../../goat/AnimatedGoat";
import { halt, REDUCED_QUERY, reduced } from "../../goat/coachGoat";
import { idleInPlace, runCalm, runLively } from "../../goat/messageGoat";
import { useCoachMark } from "../../onboarding/CoachMarkContext";
import css from "./DashboardHeaderSlide.module.css";

const GOAT_KEY = "message";

function onReducedChange(notify: () => void) {
  const mq = window.matchMedia?.(REDUCED_QUERY);
  mq?.addEventListener?.("change", notify);
  return () => mq?.removeEventListener?.("change", notify);
}

interface MessageGoatProps {
  // The message's slide is on screen.
  active: boolean;
  mood: "calm" | "lively";
  // The summary card is open: idle, don't knock the ball away.
  holding: boolean;
  iconRef: RefObject<HTMLElement | null>;
}

export function MessageGoat({ active, mood, holding, iconRef }: MessageGoatProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const { openKey, closingKey, isTourOpen } = useCoachMark();
  const hidden = openKey !== null || closingKey !== null || isTourOpen;
  // A routine's clips run to their end on their own, so turning on Reduce
  // Motion has to stop the routine here.
  const still = useSyncExternalStore(onReducedChange, reduced);
  const [wasHidden, setWasHidden] = useState(hidden);
  const [returning, setReturning] = useState(false);
  if (hidden !== wasHidden) {
    setWasHidden(hidden);
    setReturning(!hidden);
  }

  useEffect(() => {
    const host = hostRef.current;
    const svg = host?.querySelector<SVGSVGElement>("svg.goat-svg");
    if (!host || !svg || !active || hidden || still) return;
    const live = () => host.isConnected;
    if (mood === "calm") return runCalm(svg);
    if (holding) {
      idleInPlace({ key: GOAT_KEY, svg, live });
      return () => halt(GOAT_KEY);
    }
    const icon = iconRef.current;
    const screen = host.closest<HTMLElement>("[data-dashboard-header]");
    if (!icon || !screen) return;
    return runLively({
      key: GOAT_KEY,
      svg,
      host,
      icon,
      screen,
      accentLine: screen.querySelector<HTMLElement>("[data-accent-line]"),
      classes: {
        knocked: css.knocked,
        // A soft jab knocks the icon off all the same.
        soft: css.knocked,
        shoved: css.shoved,
        arcs: { mid: css.flyMid, roll: css.flyRoll, boom: css.flyBoom },
      },
      live,
    });
  }, [active, mood, holding, hidden, still, iconRef]);

  // A finished pop-in still holds its last frame over the inline transform
  // that pins a shoved goat, so it is dropped once it ends.
  const onAnimationEnd = (e: AnimationEvent<HTMLSpanElement>) => {
    if (e.target === e.currentTarget && returning) setReturning(false);
  };

  return (
    <span
      ref={hostRef}
      data-message-goat
      className={clsx(css.streakGoat, hidden && css.goatOut, returning && css.goatIn)}
      onAnimationEnd={onAnimationEnd}
      aria-hidden="true"
    >
      <AnimatedGoat />
    </span>
  );
}
