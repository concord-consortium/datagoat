// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render } from "@testing-library/react";
import { createRef, type ReactElement } from "react";

const goat = vi.hoisted(() => ({
  runCalm: vi.fn(),
  runLively: vi.fn(),
  idleInPlace: vi.fn(),
}));

vi.mock("../../goat/messageGoat", () => ({
  runCalm: goat.runCalm,
  runLively: goat.runLively,
  idleInPlace: goat.idleInPlace,
}));

vi.mock("@/goat/AnimatedGoat", async () => {
  const { createElement } = await import("react");
  return {
    AnimatedGoat: () => createElement("span", null, createElement("svg", { className: "goat-svg" })),
  };
});

const coach = vi.hoisted(() => ({ openKey: null as string | null, closingKey: null as string | null, isTourOpen: false }));

vi.mock("../../onboarding/CoachMarkContext", () => ({
  useCoachMark: () => ({ openKey: coach.openKey, closingKey: coach.closingKey, isTourOpen: coach.isTourOpen }),
}));

import { MessageGoat } from "./MessageGoat";
import css from "./DashboardHeaderSlide.module.css";

const iconRef = createRef<HTMLSpanElement>();

// The lively routine needs the header it flies the icon out of.
function renderInHeader(ui: ReactElement) {
  const header = document.body.appendChild(document.createElement("div"));
  header.setAttribute("data-dashboard-header", "");
  return render(ui, { container: header });
}

function goatProps(patch: Partial<Parameters<typeof MessageGoat>[0]> = {}) {
  return { active: true, mood: "lively" as const, holding: false, iconRef, ...patch };
}

describe("MessageGoat", () => {
  let stop: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    coach.openKey = null;
    coach.closingKey = null;
    coach.isTourOpen = false;
    stop = vi.fn();
    goat.runCalm.mockReturnValue(stop);
    goat.runLively.mockReturnValue(stop);
    (iconRef as { current: HTMLSpanElement | null }).current = document.createElement("span");
  });

  it("does nothing while its slide is inactive", () => {
    renderInHeader(<MessageGoat {...goatProps({ active: false })} />);
    expect(goat.runCalm).not.toHaveBeenCalled();
    expect(goat.runLively).not.toHaveBeenCalled();
  });

  it("plays the calm move on the rig, and stops when the slide leaves", () => {
    const { container, rerender } = renderInHeader(<MessageGoat {...goatProps({ mood: "calm" })} />);
    expect(goat.runCalm).toHaveBeenCalledTimes(1);
    expect(goat.runCalm.mock.calls[0][0]).toBe(container.querySelector("svg.goat-svg"));
    rerender(<MessageGoat {...goatProps({ mood: "calm", active: false })} />);
    expect(stop).toHaveBeenCalled();
  });

  it("runs the lively routine against the icon", () => {
    renderInHeader(<MessageGoat {...goatProps()} />);
    expect(goat.runLively).toHaveBeenCalledTimes(1);
    const parts = goat.runLively.mock.calls[0][0];
    expect(parts.icon).toBe(iconRef.current);
    // Every class it hands the routine has a rule in the module.
    const { arcs, ...rest } = parts.classes;
    for (const name of [...Object.values(rest), ...Object.values(arcs)]) expect(name).toMatch(/\w/);
  });

  it("stops at once when Reduce Motion is turned on", () => {
    let reduce = false;
    const listeners: Array<() => void> = [];
    window.matchMedia = vi.fn(() => ({
      get matches() {
        return reduce;
      },
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
    renderInHeader(<MessageGoat {...goatProps()} />);
    expect(goat.runLively).toHaveBeenCalledTimes(1);

    reduce = true;
    act(() => listeners.forEach((fn) => fn()));
    expect(stop).toHaveBeenCalled();
    expect(goat.runLively).toHaveBeenCalledTimes(1);
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("only idles while the summary card is open", () => {
    renderInHeader(<MessageGoat {...goatProps({ holding: true })} />);
    expect(goat.idleInPlace).toHaveBeenCalledTimes(1);
    expect(goat.runLively).not.toHaveBeenCalled();
  });

  it("leaves when a coach card opens and comes back when it closes", () => {
    const { container, rerender } = renderInHeader(<MessageGoat {...goatProps()} />);
    const host = container.querySelector("[data-message-goat]")!;
    expect(host.classList.contains(css.goatOut)).toBe(false);

    coach.openKey = "dashboard";
    rerender(<MessageGoat {...goatProps()} />);
    expect(stop).toHaveBeenCalled();
    expect(host.classList.contains(css.goatOut)).toBe(true);
    expect(goat.runLively).toHaveBeenCalledTimes(1);

    coach.openKey = null;
    rerender(<MessageGoat {...goatProps()} />);
    expect(host.classList.contains(css.goatOut)).toBe(false);
    expect(host.classList.contains(css.goatIn)).toBe(true);
  });
});
