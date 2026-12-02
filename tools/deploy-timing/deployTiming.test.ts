import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import {
  checkDeployTiming, deployablesTouched, deployTimingPasses, isNotDeployed, parseDeployTiming
} from "./deployTiming";

const kRepoRoot = fileURLToPath(new URL("../..", import.meta.url));

describe("firebase.json", () => {
  it("deploys the files the check looks for", () => {
    const firebase = JSON.parse(fs.readFileSync(path.join(kRepoRoot, "firebase.json"), "utf8"));
    const sources = firebase.functions.map((codebase: { source: string }) => codebase.source);
    expect(sources).toEqual(["functions"]);
    expect(firebase.firestore.rules).toBe("firestore.rules");
    expect(firebase.firestore.indexes).toBe("firestore.indexes.json");
  });
});

describe("isNotDeployed", () => {
  it("recognizes tests and docs", () => {
    expect(isNotDeployed("functions/src/auth/x.test.ts")).toBe(true);
    expect(isNotDeployed("functions/test/helpers.ts")).toBe(true);
    expect(isNotDeployed("functions/src/__snapshots__/x.test.ts.snap")).toBe(true);
    expect(isNotDeployed("functions/README.md")).toBe(true);
    expect(isNotDeployed("functions/src/index.ts")).toBe(false);
  });
});

describe("deployablesTouched", () => {
  it("finds rules and indexes by file name", () => {
    expect(deployablesTouched(["firestore.rules"])).toEqual(["rules"]);
    expect(deployablesTouched(["firestore.indexes.json"])).toEqual(["indexes"]);
  });
  it("counts deployed files in the functions folder", () => {
    expect(deployablesTouched(["functions/src/index.ts"])).toEqual(["functions"]);
    expect(deployablesTouched(["functions/package.json"])).toEqual(["functions"]);
    expect(deployablesTouched(["functions/package-lock.json"])).toEqual(["functions"]);
    expect(deployablesTouched(["functions/tsconfig.json"])).toEqual(["functions"]);
    expect(deployablesTouched(["functions/.env.datagoat-staging"])).toEqual(["functions"]);
  });
  it("ignores tests, docs, local admin scripts, non-deployed config and app code", () => {
    const files = [
      "functions/src/auth/x.test.ts",
      "functions/test/helpers.ts",
      "functions/README.md",
      "functions/scripts/metrics-export.mjs",
      "functions/vitest.config.ts",
      "functions/.gitignore",
      "functions/.env.demo-datagoat",
      "src/components/App.tsx",
      "firebase.json",
      "package.json"
    ];
    expect(deployablesTouched(files)).toEqual([]);
  });
  it("reports several deployables in a fixed order", () => {
    const files = ["firestore.indexes.json", "functions/src/index.ts", "firestore.rules"];
    expect(deployablesTouched(files)).toEqual(["functions", "rules", "indexes"]);
  });
});

const kBody = [
  "Implements the empty-document skip.",
  "",
  "> [!IMPORTANT]",
  "> **Deploy timing**",
  "> - **functions: with** — the released client waits for a comment that is never posted,",
  ">   so Ideas on an empty document looks frozen.",
  "> - **rules: before** — only widens what chat messages may contain.",
  "",
  "## Testing"
].join("\r\n");

describe("parseDeployTiming", () => {
  it("reads entries and multi-line rationales from the callout", () => {
    expect(parseDeployTiming(kBody)).toEqual({
      found: true,
      invalid: [],
      entries: [
        {
          deployable: "functions", timing: "with",
          rationale: "the released client waits for a comment that is never posted, " +
            "so Ideas on an empty document looks frozen."
        },
        { deployable: "rules", timing: "before", rationale: "only widens what chat messages may contain." }
      ]
    });
  });
  it("accepts any GitHub alert type and other separators", () => {
    const body = "> [!WARNING]\n> **Deploy timing**\n> - **indexes: after** - the old index is still queried";
    expect(parseDeployTiming(body).entries)
      .toEqual([{ deployable: "indexes", timing: "after", rationale: "the old index is still queried" }]);
  });
  it("ignores entry-like lines outside the callout", () => {
    const body = "- **functions: before** — not in a callout\n\n> **functions: before** — a plain quote";
    expect(parseDeployTiming(body)).toEqual({ found: false, entries: [], invalid: [] });
  });
  it("requires the heading to be the callout's first line", () => {
    const body = "> [!IMPORTANT]\n> Some other note\n> **Deploy timing**\n> - **functions: with** — why";
    expect(parseDeployTiming(body).found).toBe(false);
  });
  it("ignores a callout indented 4 or more spaces, which GitHub shows as code", () => {
    const callout = "> [!IMPORTANT]\n> **Deploy timing**\n> - **rules: before** — why";
    const indented = (prefix: string) => callout.split("\n").map(line => prefix + line).join("\n");
    expect(parseDeployTiming(`Example:\n\n${indented("    ")}`).found).toBe(false);
    expect(parseDeployTiming(`Example:\n\n${indented("\t")}`).found).toBe(false);
    expect(parseDeployTiming(indented("   ")).found).toBe(true);
  });
  it("stops at the end of the callout", () => {
    const body = "> [!NOTE]\n> **Deploy timing**\n> - **rules: before** — why\n\n> - **functions: with** — later quote";
    expect(parseDeployTiming(body).entries.map(entry => entry.deployable)).toEqual(["rules"]);
  });
  it("reports entries with an unknown part or timing", () => {
    const body = "> [!IMPORTANT]\n> **Deploy timing**\n> - **function: soon** — typo";
    expect(parseDeployTiming(body)).toEqual({
      found: true, entries: [], invalid: ["> - **function: soon** — typo"]
    });
  });
  it("reports an entry-like line it can't read instead of adding it to the rationale above", () => {
    const body = "> [!IMPORTANT]\n> **Deploy timing**\n> - **functions: with** — why\n> - **rules before** — typo";
    expect(parseDeployTiming(body)).toEqual({
      found: true,
      entries: [{ deployable: "functions", timing: "with", rationale: "why" }],
      invalid: ["> - **rules before** — typo"]
    });
  });
  it("reports a numbered or + list item it can't read", () => {
    const body = "> [!IMPORTANT]\n> **Deploy timing**\n> - **functions: with** — why\n" +
      "> 1. **rules before** — a\n> + **indexes** — b";
    expect(parseDeployTiming(body).invalid).toEqual(["> 1. **rules before** — a", "> + **indexes** — b"]);
  });
  it("ignores a callout inside an HTML comment or a code fence", () => {
    const callout = "> [!IMPORTANT]\n> **Deploy timing**\n> - **rules: before** — example";
    expect(parseDeployTiming(`<!--\n${callout}\n-->`)).toEqual({ found: false, entries: [], invalid: [] });
    expect(parseDeployTiming(`\`\`\`markdown\n${callout}\n\`\`\``)).toEqual({ found: false, entries: [], invalid: [] });
    expect(parseDeployTiming(`~~~\n${callout}\n~~~\n\n${callout.replace("example", "real")}`).entries)
      .toEqual([{ deployable: "rules", timing: "before", rationale: "real" }]);
  });
  it("only ends a code fence at a line with nothing but the fence marker", () => {
    const callout = "> [!IMPORTANT]\n> **Deploy timing**\n> - **rules: before** — example";
    // GitHub keeps rendering code at "```bash": a closing fence can't have text after it.
    const body = `\`\`\`markdown\n\`\`\`bash\n${callout}\n\`\`\`  \n\n${callout.replace("example", "real")}`;
    expect(parseDeployTiming(body)).toEqual({
      found: true, entries: [{ deployable: "rules", timing: "before", rationale: "real" }], invalid: []
    });
  });
  it("reports a second callout instead of skipping it", () => {
    const callout = "> [!IMPORTANT]\n> **Deploy timing**\n> - **rules: before** — why";
    const timing = parseDeployTiming(`${callout}\n\n${callout.replace("before", "after")}`);
    expect(timing.entries).toEqual([{ deployable: "rules", timing: "before", rationale: "why" }]);
    expect(timing.invalid).toEqual(["a second Deploy timing callout: > **Deploy timing**"]);
  });
  it("records an entry with no rationale", () => {
    const body = "> [!IMPORTANT]\n> **Deploy timing**\n> - **rules: before**";
    expect(parseDeployTiming(body).entries).toEqual([{ deployable: "rules", timing: "before", rationale: "" }]);
  });
});

describe("checkDeployTiming", () => {
  it("passes when each touched part has one entry with a rationale", () => {
    const check = checkDeployTiming(["functions", "rules"], parseDeployTiming(kBody));
    expect(check).toMatchObject({ missing: [], noRationale: [], duplicated: [], invalid: [], unneeded: [] });
    expect(deployTimingPasses(check)).toBe(true);
  });
  it("passes a change that touches nothing and has no callout", () => {
    expect(deployTimingPasses(checkDeployTiming([], parseDeployTiming("")))).toBe(true);
  });
  it("fails without a callout", () => {
    const check = checkDeployTiming(["rules"], parseDeployTiming("- **rules: before** — why"));
    expect(check.found).toBe(false);
    expect(deployTimingPasses(check)).toBe(false);
  });
  it("reports a missing part", () => {
    const check = checkDeployTiming(["functions", "indexes"], parseDeployTiming(kBody));
    expect(check.missing).toEqual(["indexes"]);
    expect(deployTimingPasses(check)).toBe(false);
  });
  it("reports a missing rationale", () => {
    const body = "> [!NOTE]\n> **Deploy timing**\n> - **rules: with**";
    const check = checkDeployTiming(["rules"], parseDeployTiming(body));
    expect(check.noRationale).toEqual(["rules"]);
    expect(deployTimingPasses(check)).toBe(false);
  });
  it("treats the template's <why> placeholder as a missing rationale", () => {
    const body = "> [!IMPORTANT]\n> **Deploy timing**\n> - **rules: before** — <why>";
    const check = checkDeployTiming(["rules"], parseDeployTiming(body));
    expect(check.noRationale).toEqual(["rules"]);
    expect(deployTimingPasses(check)).toBe(false);
  });
  it("reports a part given twice", () => {
    const body = "> [!NOTE]\n> **Deploy timing**\n> - **rules: before** — a\n> - **rules: after** — b";
    const check = checkDeployTiming(["rules"], parseDeployTiming(body));
    expect(check.duplicated).toEqual(["rules"]);
    expect(deployTimingPasses(check)).toBe(false);
  });
  it("fails on an invalid entry and notes entries for untouched parts", () => {
    const body = "> [!NOTE]\n> **Deploy timing**\n> - **rules: before** — a\n> - **indexes: soon** — b";
    const check = checkDeployTiming(["rules"], parseDeployTiming(body));
    expect(check.invalid).toEqual(["> - **indexes: soon** — b"]);
    expect(deployTimingPasses(check)).toBe(false);
    const extra = checkDeployTiming(["functions"], parseDeployTiming(kBody));
    expect(extra.unneeded).toEqual(["rules"]);
    expect(deployTimingPasses(extra)).toBe(true);
  });
});
