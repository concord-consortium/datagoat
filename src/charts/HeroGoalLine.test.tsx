// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { HeroGoalLine } from "./HeroGoalLine";
import type { ChartGeom } from "./chartGeom";

const geom: ChartGeom = {
  plotLeft: 56,
  plotTop: 0,
  plotRight: 312,
  plotBottom: 152,
  plotWidth: 256,
  plotHeight: 152,
};

function renderLine(props: Partial<React.ComponentProps<typeof HeroGoalLine>> = {}) {
  return render(
    <svg>
      <HeroGoalLine name="Lamar Jackson" y={80} geom={geom} {...props} />
    </svg>,
  );
}

describe("HeroGoalLine", () => {
  it("draws a dashed line across the plot with the name above it at the right", () => {
    const { container } = renderLine();
    const line = container.querySelector('line[class*="heroLine"]')!;
    expect(line.getAttribute("x1")).toBe("56");
    expect(line.getAttribute("x2")).toBe("312");
    expect(line.getAttribute("y1")).toBe("80");
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(label.textContent).toBe("Lamar Jackson");
    expect(label.getAttribute("text-anchor")).toBe("end");
    expect(Number(label.getAttribute("y"))).toBeLessThan(80);
  });

  it("puts the label below the line when there is no room above the plot top", () => {
    const { container } = renderLine({ y: 4 });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeGreaterThan(4);
  });

  it("puts the label below the line when the goal line sits just above it", () => {
    const { container } = renderLine({ y: 80, avoid: [{ top: 74, bottom: 74 }] });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeGreaterThan(80);
  });

  it("puts the label below the line when an average badge sits just above it", () => {
    const { container } = renderLine({ y: 80, avoid: [{ top: 55, bottom: 77 }] });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeGreaterThan(80);
  });

  it("keeps the label above the line when there is no room below", () => {
    const { container } = renderLine({ y: 152, avoid: [{ top: 146, bottom: 146 }] });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeLessThan(152);
  });

  it("moves the label above an average badge centred on the hero line", () => {
    const { container } = renderLine({ y: 80, avoid: [{ top: 69, bottom: 91 }] });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y"))).toBeLessThanOrEqual(66);
  });

  it("moves the label below a centred badge when there is no room above it", () => {
    const { container } = renderLine({ y: 14, avoid: [{ top: 3, bottom: 25 }] });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(Number(label.getAttribute("y")) - 12).toBeGreaterThanOrEqual(25);
  });

  it("truncates a long name with an ellipsis and keeps the full name in a title", () => {
    const long = "A".repeat(40);
    const { container } = renderLine({ name: long });
    const label = container.querySelector('text[class*="heroLabel"]')!;
    expect(label.textContent).toBe("A".repeat(22) + "…");
    expect(container.querySelector("title")!.textContent).toBe(long);
  });
});
