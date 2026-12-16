import { useCallback, useMemo, useState, type ReactNode } from "react";
import {
  CoachMarkContext,
  type CoachCardRegistration,
  type CoachMarkContextValue,
} from "../onboarding/CoachMarkContext";

// Opens whatever coach card registers, without the first-visit rule or
// session storage. Screen tests use it to check that a screen renders its
// card with the right text. Pass it to render() as `wrapper`, or wrap the
// tree in it.
export function OpenCoachCards({ children }: { children: ReactNode }) {
  const [registered, setRegistered] = useState<CoachCardRegistration | null>(null);
  const unregister = useCallback((cardKey: string) => {
    setRegistered((card) => (card?.cardKey === cardKey ? null : card));
  }, []);
  const value = useMemo<CoachMarkContextValue>(
    () => ({
      registered,
      openKey: registered?.cardKey ?? null,
      closingKey: null,
      firstVisit: true,
      register: setRegistered,
      unregister,
      isTourOpen: false,
      startTour: () => false,
      activateFromLogo: () => {},
      close: () => {},
      finishClose: () => {},
      logoButtonRef: { current: null },
    }),
    [registered, unregister],
  );
  return <CoachMarkContext.Provider value={value}>{children}</CoachMarkContext.Provider>;
}
