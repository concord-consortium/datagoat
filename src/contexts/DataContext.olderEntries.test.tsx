// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { isoAtDaysAgo } from "../utils/dates";

const fs = vi.hoisted(() => ({
  queries: [] as Array<{ path: string; field: string[]; op: string; value: unknown }>,
  docs: {} as Record<string, Array<Record<string, unknown>>>,
}));

vi.mock("firebase/firestore", () => ({
  FieldPath: class {
    segments: string[];
    constructor(...segments: string[]) {
      this.segments = segments;
    }
  },
  collection: (_db: unknown, ...parts: string[]) => ({ path: parts.join("/") }),
  where: (field: { segments: string[] }, op: string, value: unknown) => ({ field: field.segments, op, value }),
  query: (ref: { path: string }, w: { field: string[]; op: string; value: unknown }) => {
    fs.queries.push({ path: ref.path, ...w });
    return ref;
  },
  getDocs: async (ref: { path: string }) => {
    const docs = fs.docs[ref.path.split("/").at(-1)!] ?? [];
    return {
      forEach: (cb: (d: unknown) => void) =>
        docs.forEach((data) => cb({ data: () => data, ref: { path: `${ref.path}/${data.date}` } })),
    };
  },
}));
vi.mock("../firebase", () => ({ db: {} }));
vi.mock("./AuthContext", () => ({ useAuth: () => ({ user: { uid: "u1" } }) }));
vi.mock("../utils/logError", () => ({ logError: vi.fn() }));

import { useOlderEntries } from "./DataContext";

beforeEach(() => {
  fs.queries = [];
  fs.docs = {};
});

describe("useOlderEntries", () => {
  it("queries only docs that hold each metric, at the metric's field", async () => {
    renderHook(() =>
      useOlderEntries([
        { id: "leanMass", type: "health" },
        { id: "c_bone", type: "health" },
        { id: "verticalJump", type: "performance" },
      ]),
    );
    await waitFor(() => expect(fs.queries).toHaveLength(3));
    expect(fs.queries).toEqual(
      expect.arrayContaining([
        { path: "users/u1/healthEntries", field: ["leanMass"], op: "!=", value: null },
        { path: "users/u1/healthEntries", field: ["customMetrics", "c_bone"], op: "!=", value: null },
        { path: "users/u1/performanceEntries", field: ["metrics", "verticalJump"], op: "!=", value: null },
      ]),
    );
  });

  it("keeps only entries from before the live listeners' one-year window", async () => {
    fs.docs.healthEntries = [
      { version: 1, date: isoAtDaysAgo(800), leanMass: 140, availability: {} },
      { version: 1, date: isoAtDaysAgo(10), leanMass: 150, availability: {} },
    ];
    const { result } = renderHook(() => useOlderEntries([{ id: "leanMass", type: "health" }]));
    expect(result.current.loaded).toBe(false);
    await waitFor(() => expect(result.current.healthEntries).toHaveLength(1));
    expect(result.current.healthEntries[0].date).toBe(isoAtDaysAgo(800));
    expect(result.current.loaded).toBe(true);
  });

  it("reads nothing when no metric needs older entries", () => {
    const { result } = renderHook(() => useOlderEntries([]));
    expect(fs.queries).toEqual([]);
    expect(result.current.healthEntries).toEqual([]);
    expect(result.current.loaded).toBe(true);
  });
});
