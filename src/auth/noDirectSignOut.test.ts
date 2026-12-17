import { describe, it, expect } from "vitest";

// Every sign-out must go through signOutUser(), which removes this device's
// push registration before signing out. A direct call to Firebase's signOut
// would leave a shared device getting the signed-out athlete's reminders.
// This test fails if any app file other than signOutUser.ts imports it.

// Vite reads every source file as a raw string. Keys are "/src/..." paths.
const sources = import.meta.glob(["/src/**/*.ts", "/src/**/*.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const ALLOWED = "/src/auth/signOutUser.ts";

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

// True when the source takes signOut from "firebase/auth": by name
// (`import { signOut }`, also with `as`), or through a namespace import
// (`import * as fbAuth` then `fbAuth.signOut`).
export function importsFirebaseSignOut(source: string): boolean {
  const src = stripComments(source);
  const named = /import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']firebase\/auth["']/g;
  for (const match of src.matchAll(named)) {
    if (/(^|[\s,])signOut\b/.test(match[1])) return true;
  }
  const namespace = /import\s*\*\s*as\s+(\w+)\s+from\s*["']firebase\/auth["']/g;
  for (const match of src.matchAll(namespace)) {
    if (new RegExp(`\\b${match[1]}\\.signOut\\b`).test(src)) return true;
  }
  return false;
}

describe("importsFirebaseSignOut", () => {
  it.each([
    ['import { signOut } from "firebase/auth";'],
    ['import { onAuthStateChanged, signOut as firebaseSignOut } from "firebase/auth";'],
    ['import {\n  signInWithEmailAndPassword,\n  signOut,\n  type User,\n} from "firebase/auth";'],
    ['import * as fbAuth from "firebase/auth";\nawait fbAuth.signOut(auth);'],
  ])("catches %s", (source) => {
    expect(importsFirebaseSignOut(source)).toBe(true);
  });

  it.each([
    ['import { signInWithPopup, type User } from "firebase/auth";'],
    ['import { signOutUser } from "../auth/signOutUser";'],
    ['// import { signOut } from "firebase/auth";'],
    ['import * as fbAuth from "firebase/auth";\nfbAuth.signInWithPopup(auth, provider);'],
  ])("allows %s", (source) => {
    expect(importsFirebaseSignOut(source)).toBe(false);
  });
});

describe("no direct sign-out outside signOutUser", () => {
  it("has no file other than signOutUser.ts that imports Firebase's signOut", () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => path !== ALLOWED && !path.includes(".test."))
      .filter(([, src]) => importsFirebaseSignOut(src))
      .map(([path]) => path);

    expect(
      offenders,
      `Sign out with signOutUser() from src/auth/signOutUser.ts. Offending files:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });

  it("finds the source files, including signOutUser.ts", () => {
    expect(sources[ALLOWED]).toBeDefined();
    expect(importsFirebaseSignOut(sources[ALLOWED])).toBe(true);
  });
});
