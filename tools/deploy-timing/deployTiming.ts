/**
 * Which separately deployed parts of DataGOAT a change touches, and whether its PR description says
 * when each part can be deployed relative to the app (hosting) release, and why. See "Deploy timing"
 * in CLAUDE.md for the format this reads.
 *
 * Plain path rules are enough because the functions compile only files under functions/src. If they
 * start importing code from outside that folder, the rules need to change.
 */

export const kDeployables = ["functions", "rules", "indexes"] as const;
export type Deployable = typeof kDeployables[number];

export const kTimings = ["before", "with", "after"] as const;
export type Timing = typeof kTimings[number];

const kRulesFiles = ["firestore.rules"];
const kIndexesFiles = ["firestore.indexes.json"];
const kFunctionsDir = "functions/";
/**
 * Files in the functions folder that never change what is deployed: local admin scripts, test
 * config, git config, and env files for `demo-` projects (emulator-only; they can't be deployed).
 */
const kFunctionsNotDeployed = [
  /^functions\/scripts\//,
  /^functions\/vitest\.config\.[cm]?[jt]s$/,
  /^functions\/\.gitignore$/,
  /^functions\/\.env\.demo-/
];

/** Files that never ship in a deploy: tests and docs. */
export function isNotDeployed(file: string) {
  return /(^|\/)(test|__tests__|__snapshots__)\//.test(file) || /\.test\.[jt]sx?$/.test(file) || /\.md$/.test(file);
}

/** The deployables a set of changed files touches. */
export function deployablesTouched(changedFiles: string[]): Deployable[] {
  const touched = new Set<Deployable>();
  for (const file of changedFiles) {
    if (kRulesFiles.includes(file)) touched.add("rules");
    if (kIndexesFiles.includes(file)) touched.add("indexes");
    if (isNotDeployed(file)) continue;
    if (file.startsWith(kFunctionsDir) && !kFunctionsNotDeployed.some(pattern => pattern.test(file))) {
      touched.add("functions");
    }
  }
  return kDeployables.filter(deployable => touched.has(deployable));
}

export interface IDeployTimingEntry {
  deployable: Deployable;
  timing: Timing;
  rationale: string;
}

export interface IDeployTiming {
  /** Whether the description has a Deploy timing callout at all. */
  found: boolean;
  entries: IDeployTimingEntry[];
  /** Entry lines inside the callout that couldn't be read, e.g. an unknown part or timing. */
  invalid: string[];
}

const kAlertStart = /^>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i;
const kHeading = /^>\s*\*\*Deploy timing\*\*\s*$/i;
/**
 * At most 3 leading spaces before the callout's first `>`, as in GitHub. A line indented 4 spaces
 * (or a tab) is shown as code or nested in a list, and either way not as an alert.
 */
const kAlertIndent = /^ {0,3}>/;
const kEntry = /^>\s*[-*]\s+\*\*([^:*]+):\s*([^*]+)\*\*\s*(?:[—–:-]\s*)?(.*)$/;
/**
 * A list item opening with bold text: meant as an entry, whether or not kEntry can read it. Any
 * list marker counts, so a numbered or `+` item is reported rather than read as rationale.
 */
const kEntryLike = /^>\s*(?:[-*+]|\d+[.)])\s+\*\*/;

/**
 * Read the Deploy timing callout from a PR description:
 *
 *   > [!IMPORTANT]
 *   > **Deploy timing**
 *   > - **functions: with** — why
 *
 * Only a GitHub alert whose first line is the **Deploy timing** heading counts, so a line that
 * happens to look like an entry elsewhere in the description is never read as one. An entry's
 * rationale may continue on following quoted lines.
 *
 * HTML comments and fenced code blocks don't render, so a callout inside one (a template, or an
 * example) is ignored. A second callout is reported as invalid rather than skipped, since either
 * one could be the one the author meant.
 */
export function parseDeployTiming(body: string): IDeployTiming {
  const result: IDeployTiming = { found: false, entries: [], invalid: [] };
  const lines = renderedLines(body);
  for (let i = 0; i < lines.length - 1; i++) {
    if (!kAlertIndent.test(lines[i]) || !kAlertStart.test(lines[i].trim()) || !kHeading.test(lines[i + 1].trim())) {
      continue;
    }
    if (result.found) {
      result.invalid.push(`a second Deploy timing callout: ${lines[i + 1].trim()}`);
      continue;
    }
    result.found = true;
    let current: IDeployTimingEntry | undefined;
    for (let j = i + 2; j < lines.length && lines[j].trim().startsWith(">"); j++) {
      const line = lines[j].trim();
      const entry = line.match(kEntry);
      if (entry) {
        const deployable = entry[1].trim().toLowerCase() as Deployable;
        const timing = entry[2].trim().toLowerCase() as Timing;
        if (kDeployables.includes(deployable) && kTimings.includes(timing)) {
          current = { deployable, timing, rationale: entry[3].trim() };
          result.entries.push(current);
        } else {
          current = undefined;
          result.invalid.push(line);
        }
      } else if (kEntryLike.test(line)) {
        // A misspelled entry, e.g. a missing colon. Taken as a rationale continuation, it would
        // hide inside the entry above and the check would pass.
        current = undefined;
        result.invalid.push(line);
      } else if (current) {
        const continuation = line.replace(/^>\s*/, "");
        if (continuation) current.rationale = `${current.rationale} ${continuation}`.trim();
      }
    }
  }
  return result;
}

/**
 * The description's lines with HTML comments and fenced code blocks blanked out. Blank lines keep
 * the rest in place and end any callout the removed text interrupted.
 */
function renderedLines(body: string) {
  const withoutComments = body.replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?(?:-->|$)/g, comment => comment.replace(/[^\n]/g, ""));
  let fence: string | undefined;
  return withoutComments.split("\n").map(line => {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/)?.[1];
    if (fence) {
      // A closing fence uses the same character, at least as many of them, and nothing after
      // them but spaces. A line like "```bash" inside the block is still code.
      const closes = marker && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker;
      if (closes) fence = undefined;
      return "";
    }
    if (marker) {
      fence = marker;
      return "";
    }
    return line.trimEnd();
  });
}

export interface IDeployTimingCheck {
  touched: Deployable[];
  found: boolean;
  /** Touched parts with no entry. */
  missing: Deployable[];
  /** Touched parts with an entry but no rationale (or only a placeholder such as `<why>`). */
  noRationale: Deployable[];
  /** Parts with more than one entry. */
  duplicated: Deployable[];
  invalid: string[];
  /** Entries for parts the change doesn't touch; harmless but probably stale. */
  unneeded: Deployable[];
}

// The template's `<why>`, left unfilled. GitHub hides it as an HTML tag, so the
// rendered description would show an empty reason.
const kPlaceholderRationale = /^<[^>]*>$/;

function hasRationale(entry: IDeployTimingEntry) {
  return !!entry.rationale && !kPlaceholderRationale.test(entry.rationale);
}

export function checkDeployTiming(touched: Deployable[], timing: IDeployTiming): IDeployTimingCheck {
  const result: IDeployTimingCheck = {
    touched, found: timing.found, missing: [], noRationale: [], duplicated: [], invalid: timing.invalid, unneeded: []
  };
  for (const deployable of kDeployables) {
    const entries = timing.entries.filter(entry => entry.deployable === deployable);
    if (!touched.includes(deployable)) {
      if (entries.length) result.unneeded.push(deployable);
      continue;
    }
    if (entries.length === 0) result.missing.push(deployable);
    if (entries.length > 1) result.duplicated.push(deployable);
    if (entries.some(entry => !hasRationale(entry))) result.noRationale.push(deployable);
  }
  return result;
}

export function deployTimingPasses(check: IDeployTimingCheck) {
  if (check.touched.length === 0) return true;
  return check.found && !check.missing.length && !check.noRationale.length &&
    !check.duplicated.length && !check.invalid.length;
}
