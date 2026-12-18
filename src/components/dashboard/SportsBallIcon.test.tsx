// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { SportsBallIcon } from "./SportsBallIcon";
import { SPORTS_BALLS } from "../../data/motivationMessages";

describe("SportsBallIcon", () => {
  it.each(SPORTS_BALLS)("draws the %s ball", (ball) => {
    const { container } = render(<SportsBallIcon ball={ball} />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("data-ball")).toBe(ball);
    expect(svg?.querySelector(`mask#ball-${ball}-cut`)).not.toBeNull();
  });

  it("passes props through to the svg", () => {
    const { container } = render(<SportsBallIcon ball="tennis" className="big" />);
    expect(container.querySelector("svg")?.getAttribute("class")).toBe("big");
  });
});
