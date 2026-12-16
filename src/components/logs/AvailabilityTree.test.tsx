// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { AvailabilityTree } from "./AvailabilityTree";
import type { HealthEntry } from "../../types/data";

type Avail = HealthEntry["availability"];

const EMPTY: Avail = {};

function renderTree(value: Avail) {
  const onChange = vi.fn<(next: Avail) => void>();
  const utils = render(
    <AvailabilityTree
      competitionTerm="game"
      value={value}
      onChange={onChange}
      labelledBy="lbl"
    />,
  );
  const radios = Array.from(
    utils.container.querySelectorAll("input[type='radio']"),
  ) as HTMLInputElement[];
  return { onChange, radios, ...utils };
}

describe("AvailabilityTree", () => {
  // Radio order: 0 practice Y, 1 practice N, 2 game Y, 3 game N.
  it("asks whether you participated, if there was a practice or a game", () => {
    const { getByText } = renderTree(EMPTY);
    expect(getByText("If there was a practice, did you participate?")).toBeTruthy();
    expect(getByText("If there was a game, did you participate?")).toBeTruthy();
  });

  it("records the event as held along with the answer", () => {
    const { radios, onChange } = renderTree(EMPTY);
    fireEvent.click(radios[3]);
    expect(onChange).toHaveBeenCalledWith({ gameHeld: true, gameParticipation: false });
  });

  it("keeps the other side's answer", () => {
    const { radios, onChange } = renderTree({ gameHeld: true, gameParticipation: true });
    fireEvent.click(radios[0]);
    expect(onChange).toHaveBeenCalledWith({
      gameHeld: true,
      gameParticipation: true,
      practiceHeld: true,
      practiceParticipation: true,
    });
  });

  it("clears both fields when the chosen answer is clicked again", () => {
    const { radios, onChange } = renderTree({ practiceHeld: true, practiceParticipation: false });
    expect(radios[1].checked).toBe(true);
    fireEvent.click(radios[1]);
    expect(onChange).toHaveBeenCalledWith({ practiceHeld: undefined, practiceParticipation: undefined });
  });

  it("tells the athlete how to clear an answer", () => {
    const { getByRole } = renderTree(EMPTY);
    expect(getByRole("group")).toHaveAccessibleDescription("To clear an answer, select it again.");
  });

  it("shows no answer for an older entry that says the event was not held", () => {
    const { radios } = renderTree({ practiceHeld: false, gameHeld: true });
    expect(radios.some((r) => r.checked)).toBe(false);
  });

  it("uses the athlete's term for a game", () => {
    const { getByText } = render(
      <AvailabilityTree competitionTerm="match" value={EMPTY} onChange={vi.fn()} labelledBy="lbl" />,
    );
    expect(getByText("If there was a match, did you participate?")).toBeTruthy();
  });

  it("names each Y/N pair by its question", () => {
    const { getAllByRole } = renderTree(EMPTY);
    const groups = getAllByRole("radiogroup");
    expect(groups.map((g) => g.getAttribute("aria-labelledby")).every(Boolean)).toBe(true);
    expect(groups).toHaveLength(2);
  });

  describe("no practice or game", () => {
    const restDay = (utils: ReturnType<typeof renderTree>) =>
      utils.getByRole("checkbox", { name: "No practice or game today" }) as HTMLInputElement;

    it("records both events as not held, so the day counts as logged", () => {
      const utils = renderTree(EMPTY);
      fireEvent.click(restDay(utils));
      expect(utils.onChange).toHaveBeenCalledWith({
        practiceHeld: false,
        practiceParticipation: undefined,
        gameHeld: false,
        gameParticipation: undefined,
      });
    });

    it("is checked for a stored rest day and clears it when clicked again", () => {
      const utils = renderTree({ practiceHeld: false, gameHeld: false });
      expect(restDay(utils).checked).toBe(true);
      fireEvent.click(restDay(utils));
      expect(utils.onChange).toHaveBeenCalledWith({
        practiceHeld: undefined,
        practiceParticipation: undefined,
        gameHeld: undefined,
        gameParticipation: undefined,
      });
    });

    it("gives way when a question is answered", () => {
      const utils = renderTree({ practiceHeld: false, gameHeld: false });
      fireEvent.click(utils.radios[0]);
      expect(utils.onChange).toHaveBeenCalledWith({
        practiceHeld: true,
        practiceParticipation: true,
        gameHeld: undefined,
      });
    });
  });
});
