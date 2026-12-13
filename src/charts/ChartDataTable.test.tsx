// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { ChartDataTable } from "./ChartDataTable";

const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent);
const cells = () => screen.getAllByRole("cell").map((td) => td.textContent);

describe("ChartDataTable", () => {
  it("keeps Date and Value columns for a plain series", () => {
    render(
      <ChartDataTable
        title="Lean Mass"
        metricId="leanMass"
        data={[{ date: "2026-05-01", value: 65 }, { date: "2026-05-02", value: null }]}
      />,
    );
    expect(headers()).toEqual(["Date", "Value"]);
    expect(cells()).toEqual(["2026-05-01", "65 kg", "2026-05-02", "—"]);
  });

  it("gives a pair Practice and game columns: a dash for not logged, 0% for didn't participate", () => {
    render(
      <ChartDataTable
        title="Availability"
        metricId="availability"
        gameLabel="Match"
        data={[
          { date: "2026-05-01", value: 100, gameValue: 0 },
          { date: "2026-05-02", value: null, gameValue: 100 },
        ]}
      />,
    );
    expect(headers()).toEqual(["Date", "Practice", "Match"]);
    expect(cells()).toEqual(["2026-05-01", "100%", "0%", "2026-05-02", "—", "100%"]);
  });
});
