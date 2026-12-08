// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChartHeading } from "./ChartHeading";
import { rangeLabel } from "../components/dashboard/TimeRangePicker";

describe("ChartHeading", () => {
  it("shows the title, then the date range", () => {
    render(<ChartHeading title="Your Lean Mass" range="2w" />);
    const title = screen.getByText("Your Lean Mass");
    const date = screen.getByText(rangeLabel("2w"));
    expect(
      title.compareDocumentPosition(date) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
