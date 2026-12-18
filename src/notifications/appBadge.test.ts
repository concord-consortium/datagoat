// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearAppBadge, clearAppBadgeWhenOpened } from "./appBadge";

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  document.dispatchEvent(new Event("visibilitychange"));
}

afterEach(() => {
  delete (navigator as { clearAppBadge?: unknown }).clearAppBadge;
});

describe("clearAppBadge", () => {
  it("clears the badge where supported", () => {
    const clear = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clearAppBadge: clear });
    clearAppBadge();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it("does nothing where badges aren't supported", () => {
    expect(() => clearAppBadge()).not.toThrow();
  });

  it("ignores a failed clear", () => {
    const rejected = Promise.reject(new Error("no"));
    const caught = vi.spyOn(rejected, "catch");
    Object.assign(navigator, { clearAppBadge: vi.fn(() => rejected) });
    clearAppBadge();
    // The failure is handled, so it can't show up as an unhandled error.
    expect(caught).toHaveBeenCalledTimes(1);
    rejected.then(undefined, () => undefined);

    Object.assign(navigator, {
      clearAppBadge: vi.fn(() => {
        throw new Error("no");
      }),
    });
    expect(() => clearAppBadge()).not.toThrow();
  });
});

describe("clearAppBadgeWhenOpened", () => {
  it("clears on start and each time the app comes to the front", () => {
    const clear = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clearAppBadge: clear });

    clearAppBadgeWhenOpened();
    expect(clear).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    expect(clear).toHaveBeenCalledTimes(1);

    setVisibility("visible");
    expect(clear).toHaveBeenCalledTimes(2);
  });
});
