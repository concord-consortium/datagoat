// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DndContext } from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { SortableMetricRow } from "./SortableMetricRow";

function renderRow(
  isCustom: boolean,
  type: "health" | "performance" | "competition" = "health",
  checked = true,
  id = "leanMass",
  name = "Lean Mass",
  scheduleLabel = "Daily",
) {
  return render(
    <MemoryRouter>
      <DndContext>
        <SortableContext items={[id]}>
          <table>
            <tbody>
              <SortableMetricRow
                id={id}
                name={name}
                type={type}
                checked={checked}
                onToggleCheck={vi.fn()}
                reorderHintId="hint"
                isCustom={isCustom}
                scheduleLabel={scheduleLabel}
              />
            </tbody>
          </table>
        </SortableContext>
      </DndContext>
    </MemoryRouter>,
  );
}

describe("SortableMetricRow edit icon", () => {
  it("renders an Edit link for a built-in metric row", () => {
    renderRow(false);
    const link = screen.getByRole("link", { name: "Edit Lean Mass" });
    expect(link).toHaveAttribute("href", "/add-metric/health/leanMass");
  });

  it("renders an Edit link for a custom metric row", () => {
    renderRow(true);
    expect(
      screen.getByRole("link", { name: "Edit Lean Mass" }),
    ).toHaveAttribute("href", "/add-metric/health/leanMass");
  });

  it("renders an Edit link for a performance metric row when tracked", () => {
    renderRow(false, "performance", true, "fortyYardDash", "40-Yard Dash");
    const link = screen.getByRole("link", { name: "Edit 40-Yard Dash" });
    expect(link).toHaveAttribute(
      "href",
      "/add-metric/performance/fortyYardDash",
    );
  });

  it("does not render an Edit link for an unchecked (untracked) row", () => {
    renderRow(false, "health", false);
    expect(screen.queryByRole("link", { name: /^Edit / })).toBeNull();
  });

  it("shows the edit icon (an SVG), not the old text glyph", () => {
    renderRow(false);
    const link = screen.getByRole("link", { name: "Edit Lean Mass" });
    expect(link.querySelector("svg")).not.toBeNull();
    expect(link.textContent).not.toContain("✏");
  });

  it("puts the Info cell before the Edit cell", () => {
    renderRow(false);
    const cells = Array.from(screen.getAllByRole("cell"));
    const info = screen.getByRole("link", { name: "Lean Mass info" });
    const edit = screen.getByRole("link", { name: "Edit Lean Mass" });
    const infoIdx = cells.findIndex((c) => c.contains(info));
    const editIdx = cells.findIndex((c) => c.contains(edit));
    expect(infoIdx).toBeGreaterThanOrEqual(0);
    expect(editIdx).toBe(infoIdx + 1);
  });

  it("keeps an empty Edit cell on an untracked row so the columns line up", () => {
    renderRow(false, "health", false);
    expect(screen.getAllByRole("cell")).toHaveLength(5);
  });
});

describe("SortableMetricRow logging frequency", () => {
  it("shows the schedule label under the name", () => {
    renderRow(false, "health", true, "leanMass", "Lean Mass", "2× yearly");
    expect(screen.getByText("Log: 2× yearly")).toBeInTheDocument();
  });

  it("keeps the schedule line out of the name link's accessible name", () => {
    renderRow(false);
    expect(screen.getByText("Log: Daily")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Lean Mass" }),
    ).toHaveAttribute("href", "/health/leanMass");
  });
});

describe("SortableMetricRow definition link", () => {
  it("renders the metric name as a link to the metric's definition", () => {
    renderRow(false);
    const link = screen.getByRole("link", { name: "Lean Mass" });
    expect(link).toHaveAttribute("href", "/health/leanMass");
  });
});
