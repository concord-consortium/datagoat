// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TextField } from "./TextField";

describe("TextField", () => {
  it("renders a locked field read-only, not disabled, with a lock icon", () => {
    const { container } = render(
      <TextField id="tf-name" label="Name" value="Hydration" locked />,
    );
    const input = screen.getByLabelText("Name") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input).toHaveAttribute("aria-readonly", "true");
    expect(input).not.toBeDisabled();
    expect(input.value).toBe("Hydration");
    expect(container.querySelector("svg[class*='fieldLockIcon']")).not.toBeNull();
    expect(input.parentElement!.className).toMatch(/lockedWrap/);
  });

  it("lets locked win over disabled", () => {
    render(<TextField id="tf-name" label="Name" value="x" locked disabled />);
    const input = screen.getByLabelText("Name");
    expect(input).not.toBeDisabled();
    expect(input).toHaveAttribute("readonly");
  });

  it("links describedBy after the error and the hint", () => {
    render(
      <>
        <TextField
          id="tf-goal"
          label="Goal"
          value="3"
          hint="A hint."
          describedBy="elsewhere"
          error="Too big."
        />
        <p id="elsewhere">More help.</p>
      </>,
    );
    expect(screen.getByLabelText("Goal")).toHaveAttribute(
      "aria-describedby",
      "tf-goal-error tf-goal-hint elsewhere",
    );
  });

  it("renders no lock icon and no wrapper when not locked", () => {
    const { container } = render(
      <TextField id="tf-name" label="Name" value="Hydration" />,
    );
    const input = screen.getByLabelText("Name") as HTMLInputElement;
    expect(input.readOnly).toBe(false);
    expect(input).not.toHaveAttribute("aria-readonly");
    expect(container.querySelector("svg")).toBeNull();
    expect(input.parentElement!.className).toMatch(/fieldWrap/);
  });
});
