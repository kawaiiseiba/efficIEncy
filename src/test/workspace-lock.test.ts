import { afterEach, describe, expect, it } from "vitest";
import { createLock, matchesLock, opensLock, passwordProblem } from "@/lib/workspace-lock";
import { accessOf, canEnter, forgetAllAccess, createWorkspace, deleteWorkspace, forgetUnlocked, loadLibrary, markUnlocked, markViewOnly, setWorkspaceLock } from "@/lib/storage";
import { readLibrary } from "@/lib/workspaces";

afterEach(() => forgetAllAccess());

describe("workspace passwords", () => {
  it("stores only a hash that matches the original password", async () => {
    const lock = await createLock("line-one");
    expect(JSON.stringify(lock)).not.toContain("line-one");
    expect(await matchesLock(lock, "line-one")).toBe(true);
    expect(await matchesLock(lock, "line-two")).toBe(false);
  });

  it("a locked workspace opens only with its own password (no rotating master code)", async () => {
    const lock = await createLock("secret");
    expect(await opensLock(lock, "secret")).toBe(true);
    expect(await opensLock(lock, "ie091505")).toBe(false);
    expect(await opensLock(lock, "wrong")).toBe(false);
    expect(JSON.stringify(lock)).not.toContain("secret");
  });

  it("new passwords need at least 4 characters and a matching confirmation", () => {
    expect(passwordProblem("abc", "abc")).toMatch(/at least 4/);
    expect(passwordProblem("abcd", "abce")).toMatch(/match/);
    expect(passwordProblem("abcd", "abcd")).toBeNull();
  });

  it("locks are saved with the workspace, block entry until unlocked, and can be removed", async () => {
    const ws = await createWorkspace("Locked line");
    await setWorkspaceLock(ws.id, await createLock("secret"));
    let saved = (await loadLibrary()).workspaces.find((w) => w.id === ws.id)!;
    expect(saved.lock).toBeDefined();
    expect(canEnter(saved)).toBe(false);
    markUnlocked(ws.id);
    expect(canEnter(saved)).toBe(true);
    forgetUnlocked(ws.id);
    expect(canEnter(saved)).toBe(false);

    await setWorkspaceLock(ws.id, undefined);
    saved = (await loadLibrary()).workspaces.find((w) => w.id === ws.id)!;
    expect(saved.lock).toBeUndefined();
    expect(canEnter(saved)).toBe(true);
    await deleteWorkspace(ws.id);
  });

  it("view only opens a locked workspace without editing; unlocking upgrades it and locking ends it", async () => {
    const ws = await createWorkspace("Shared line");
    await setWorkspaceLock(ws.id, await createLock("secret"));
    const saved = (await loadLibrary()).workspaces.find((w) => w.id === ws.id)!;
    expect(accessOf(saved)).toBe("none");
    markViewOnly(ws.id);
    expect(accessOf(saved)).toBe("view");
    expect(canEnter(saved)).toBe(false);
    markUnlocked(ws.id);
    expect(accessOf(saved)).toBe("edit");
    forgetUnlocked(ws.id);
    expect(accessOf(saved)).toBe("none");
    markViewOnly(ws.id);
    forgetUnlocked(ws.id);
    expect(accessOf(saved)).toBe("none");
    await deleteWorkspace(ws.id);
  });

  it("an unlocked workspace is never downgraded to view only", async () => {
    const ws = await createWorkspace("Open line");
    await setWorkspaceLock(ws.id, await createLock("secret"));
    const saved = (await loadLibrary()).workspaces.find((w) => w.id === ws.id)!;
    markUnlocked(ws.id);
    markViewOnly(ws.id);
    expect(accessOf(saved)).toBe("edit");
    await deleteWorkspace(ws.id);
  });

  it("reading the library drops a malformed lock instead of locking forever", () => {
    const lib = readLibrary({ workspaces: [{ id: "w", name: "W", createdAt: 1, lock: { salt: 1 } }], spreadsheets: [] });
    expect(lib.workspaces[0]?.lock).toBeUndefined();
  });
});
