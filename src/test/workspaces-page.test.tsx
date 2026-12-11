import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createLock } from "@/lib/workspace-lock";
import { accessOf, createWorkspace, deleteWorkspace, forgetAllAccess, loadLibrary, markUnlocked, setWorkspaceLock } from "@/lib/storage";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to: _to, ...rest }: { children: React.ReactNode; to: string }) => <a {...rest}>{children}</a>,
  useNavigate: () => navigate,
}));
const { WorkspacesPage } = await import("@/components/WorkspacesPage");
const { WorkspaceSetup } = await import("@/components/WorkspaceSetup");

afterEach(() => { cleanup(); navigate.mockReset(); forgetAllAccess(); });

describe("Workspaces page", () => {
  it("clicking a locked workspace always asks for the password, even after it was unlocked", async () => {
    const ws = await createWorkspace("Guarded line");
    await setWorkspaceLock(ws.id, await createLock("secret"));
    markUnlocked(ws.id);
    render(<WorkspacesPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Guarded line (locked)" }));
    expect(await screen.findByRole("button", { name: /View only/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Unlock/ })).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    const saved = (await loadLibrary()).workspaces.find((w) => w.id === ws.id)!;
    expect(accessOf(saved)).toBe("none");
    await deleteWorkspace(ws.id);
  });

  it("an open workspace (no password) goes straight in", async () => {
    const ws = await createWorkspace("Open line");
    render(<WorkspacesPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Open line" }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: "/workspace/$workspaceId", params: { workspaceId: ws.id } }));
    await deleteWorkspace(ws.id);
  });

  it("New workspace creates an open workspace right away and opens its setup inside it", async () => {
    render(<WorkspacesPage />);
    fireEvent.click(await screen.findByRole("button", { name: /New workspace/ }));
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const ws = (await loadLibrary()).workspaces.at(-1)!;
    expect(ws.name).toBe("My Workspace");
    expect(ws.lock).toBeUndefined();
    expect(navigate).toHaveBeenCalledWith({ to: "/workspace/$workspaceId", params: { workspaceId: ws.id }, search: { setup: true } });
    expect(screen.queryByRole("dialog")).toBeNull();
    await deleteWorkspace(ws.id);
  });
});

describe("workspace setup inside the workspace", () => {
  const setupFor = async (name: string) => {
    const ws = await createWorkspace(name);
    const onDone = vi.fn();
    render(<WorkspaceSetup workspace={ws} others={(await loadLibrary()).workspaces} onDone={onDone} onDiscard={() => {}} />);
    return { ws, onDone };
  };

  it("saving with a password renames, locks and keeps it open for editing", async () => {
    const { ws, onDone } = await setupFor("My Workspace");
    fireEvent.change(screen.getByLabelText("Workspace name"), { target: { value: "Secured line" } });
    fireEvent.click(screen.getByRole("switch", { name: "Protect with a password" }));
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "line-pw" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "line-pw" } });
    fireEvent.click(screen.getByRole("button", { name: /Save and continue/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const saved = (await loadLibrary()).workspaces.find((w) => w.id === ws.id)!;
    expect(saved.name).toBe("Secured line");
    expect(saved.lock).toBeDefined();
    expect(accessOf(saved)).toBe("edit");
    await deleteWorkspace(ws.id);
  });

  it("a mismatched password blocks saving", async () => {
    const { ws, onDone } = await setupFor("Typo line");
    fireEvent.click(screen.getByRole("switch", { name: "Protect with a password" }));
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "abcd" } });
    fireEvent.change(screen.getByLabelText("Confirm password"), { target: { value: "abce" } });
    fireEvent.click(screen.getByRole("button", { name: /Save and continue/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/match/);
    expect(onDone).not.toHaveBeenCalled();
    expect((await loadLibrary()).workspaces.find((w) => w.id === ws.id)!.lock).toBeUndefined();
    await deleteWorkspace(ws.id);
  });

  it("without the password switch the workspace stays open", async () => {
    const { ws, onDone } = await setupFor("Skipped line");
    fireEvent.click(screen.getByRole("button", { name: /Save and continue/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect((await loadLibrary()).workspaces.find((w) => w.id === ws.id)!.lock).toBeUndefined();
    await deleteWorkspace(ws.id);
  });

  it("a name already used by another workspace cannot be saved", async () => {
    const other = await createWorkspace("Line 1");
    const { ws } = await setupFor("My Workspace");
    fireEvent.change(screen.getByLabelText("Workspace name"), { target: { value: "line 1" } });
    expect(screen.getByRole("button", { name: /Save and continue/ })).toBeDisabled();
    await deleteWorkspace(ws.id);
    await deleteWorkspace(other.id);
  });
});
