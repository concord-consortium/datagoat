// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChartTypeToggle } from "./ChartTypeToggle";

describe("ChartTypeToggle", () => {
  it("marks the current type and reports a new pick", async () => {
    const onChange = vi.fn();
    render(<ChartTypeToggle value="bar" onChange={onChange} ariaLabel="Lean Mass graph type" />);
    expect(screen.getByRole("button", { name: "Daily values" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Average Goal Achievement" }));
    expect(onChange).toHaveBeenCalledWith("donut");
  });
});
