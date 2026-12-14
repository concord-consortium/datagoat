// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  SPOTLIGHT_PADDING,
  buildRingRect,
  includeOverflow,
  inset,
  pill,
  rightHalfTo,
  tightRight,
} from "./tourRingRects";

// The padded rect the library would pass in.
const RECT = new DOMRect(10, 100, 200, 40);

function stubRect(el: Element, rect: Partial<DOMRect>) {
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    x: 0,
    y: 0,
    ...rect,
  } as DOMRect);
}

beforeAll(() => {
  // jsdom has no Range.getClientRects; give the tests something to stub.
  if (!Range.prototype.getClientRects) {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("tour ring rects", () => {
  it("pill rounds the ends", () => {
    expect(pill()(RECT)).toEqual({ top: 100, left: 10, width: 200, height: 40, radius: 20 });
  });

  it("inset keeps the highlight in from the boundary's sides", () => {
    const boundary = document.createElement("main");
    stubRect(boundary, { left: 50, width: 400 });
    expect(inset(12, () => boundary)(RECT)).toEqual({
      top: 100,
      left: 62,
      width: 376,
      height: 40,
    });
  });

  it("inset leaves the rect alone without a boundary", () => {
    expect(inset(12, () => null)(RECT)).toEqual({ top: 100, left: 10, width: 200, height: 40 });
  });

  it("tightRight pulls the right edge in", () => {
    expect(tightRight(8)(RECT).width).toBe(192);
  });

  it("includeOverflow reaches the lowest descendant", () => {
    const target = document.createElement("div");
    const label = document.createElement("span");
    target.appendChild(label);
    // The target's box ends at 134 (the padded rect's 140 minus padding);
    // its label hangs down to 160.
    stubRect(target, { top: 106, bottom: 134 });
    stubRect(label, { bottom: 160 });
    const result = includeOverflow(target)(RECT);
    expect(result.top).toBe(100);
    expect(result.height).toBe(160 + SPOTLIGHT_PADDING - 100);
  });

  it("includeOverflow keeps the height when nothing hangs below", () => {
    const target = document.createElement("div");
    stubRect(target, { top: 106, bottom: 134 });
    expect(includeOverflow(target)(RECT).height).toBe(40);
  });

  it("rightHalfTo ends halfway between the text and the other element", () => {
    const target = document.createElement("td");
    target.textContent = "Hydration";
    document.body.appendChild(target);
    const other = document.createElement("button");
    stubRect(other, { left: 300 });
    vi.spyOn(Range.prototype, "getClientRects").mockReturnValue([
      { right: 120 },
      { right: 140 },
    ] as unknown as DOMRectList);
    // Text ends at 140; halfway to 300 is 220; the rect starts at 10.
    expect(rightHalfTo(target, other)(RECT).width).toBe(210);
  });

  it("rightHalfTo falls back to the target's box when the text can't be measured", () => {
    const target = document.createElement("td");
    stubRect(target, { right: 180 });
    const other = document.createElement("button");
    stubRect(other, { left: 300 });
    vi.spyOn(Range.prototype, "getClientRects").mockReturnValue(
      [] as unknown as DOMRectList,
    );
    expect(rightHalfTo(target, other)(RECT).width).toBe(240 - 10);
  });

  it("rightHalfTo leaves the rect alone without the other element", () => {
    const target = document.createElement("td");
    expect(rightHalfTo(target, null)(RECT).width).toBe(200);
  });

  it("buildRingRect picks the helper for each kind", () => {
    const target = document.createElement("div");
    const env = { boundary: () => null, findTarget: () => null };
    expect(buildRingRect({ kind: "pill" }, target, env)(RECT).radius).toBe(20);
    expect(buildRingRect({ kind: "tightRight", px: 3 }, target, env)(RECT).width).toBe(197);
  });
});
