import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Building2, ImageIcon, Lightbulb, Lock, LogOut, Pencil, Plus, ShieldCheck, Trash2, Unlock, Users, X } from "lucide-react";
import { askConfirm } from "@/lib/confirm";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NetworkParticles } from "@/components/NetworkParticles";
import { ProcessCatalog } from "@/components/ProcessCatalog";
import { ExtraProcessesAdmin, StandardProcessesAdmin, StyleTemplatesAdmin } from "@/components/StyleTemplates";
import { ImageBox } from "@/components/StylePhoto";
import { hasAdmin, revokeAdmin } from "@/lib/admin";
import { acceptSuggestion, addDepartment, DEFAULT_DEPARTMENT, dismissSuggestion, isDuplicateDepartment, updateSuggestion, withCatalog, type Department, type SuggestedProcess, type SuggestionEdit } from "@/lib/departments";
import { DEFAULT_PAX, defaultQty } from "@/lib/process-catalog";
import { uid } from "@/lib/line";
import {
  deleteWorkspace, loadAdminSettings, loadLibrary, saveDepartments, saveGlobalLogo, setWorkspaceDepartment, setWorkspaceLock,
} from "@/lib/storage";
import { spreadsheetsOf, type Library } from "@/lib/workspaces";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — efficIEncy" },
      { name: "description", content: "Private administration for efficIEncy workspaces, departments and branding." },
      { property: "og:title", content: "Admin — efficIEncy" },
      { property: "og:description", content: "Private administration for efficIEncy." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const navigate = useNavigate();
  const [allowed, setAllowed] = useState(false);
  const [lib, setLib] = useState<Library | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [logo, setLogo] = useState("");

  useEffect(() => {
    if (!hasAdmin()) { navigate({ to: "/credits", replace: true }); return; }
    setAllowed(true);
  }, [navigate]);

  const refresh = useCallback(async () => {
    try {
      const [l, a] = await Promise.all([loadLibrary(), loadAdminSettings()]);
      setLib(l); setDepartments(a.departments); setLogo(a.logo);
    } catch { toast.error("App storage is unavailable."); }
  }, []);
  useEffect(() => { if (allowed) void refresh(); }, [allowed, refresh]);

  const exit = () => { revokeAdmin(); navigate({ to: "/" }); };
  const changeDepartments = async (next: Department[]) => {
    setDepartments(next);
    try { await saveDepartments(next); } catch { toast.error("Could not save departments."); }
  };

  if (!allowed) return <div className="min-h-screen bg-background" />;

  return (
    <div className="relative min-h-screen overflow-hidden bg-background font-sans text-foreground">
      <NetworkParticles />
      <header className="relative z-10 border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <Link to="/" aria-label="efficIEncy home"><BrandLogo /></Link>
          <span className="flex items-center gap-1 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-primary"><ShieldCheck className="size-3" /> Admin</span>
          <Button size="sm" variant="outline" className="ml-auto" onClick={exit}><LogOut /> Lock & exit</Button>
        </div>
      </header>
      <main className="relative z-10 mx-auto max-w-6xl space-y-4 px-6 py-8">
        <h1 className="text-3xl font-bold tracking-tight">Admin</h1>
        <Tabs defaultValue="workspaces">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="workspaces"><Users className="mr-1 size-4" /> Workspaces</TabsTrigger>
            <TabsTrigger value="departments"><Building2 className="mr-1 size-4" /> Departments</TabsTrigger>
            <TabsTrigger value="logo"><ImageIcon className="mr-1 size-4" /> Logo</TabsTrigger>
          </TabsList>
          <TabsContent value="workspaces"><WorkspacesAdmin lib={lib} departments={departments} onChanged={refresh} /></TabsContent>
          <TabsContent value="departments"><DepartmentsAdmin departments={departments} lib={lib} onChange={changeDepartments} onRetagged={() => { void loadLibrary().then(setLib); }} /></TabsContent>
          <TabsContent value="logo">
            <section className="bento-glass space-y-3 rounded-2xl p-6">
              <p className="bento-label">Company logo</p>
              <p className="text-sm text-muted-foreground">Placed at the top-left of every sheet in every Excel export, across all workspaces.</p>
              <ImageBox image={logo} alt="Company logo" noun="logo" fit="contain" png className="h-48 w-full rounded-md border border-border"
                onChange={(url) => { setLogo(url); saveGlobalLogo(url).then(() => toast.success(url ? "Logo saved" : "Logo removed"), () => toast.error("Could not save the logo.")); }} />
            </section>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function WorkspacesAdmin({ lib, departments, onChanged }: { lib: Library | null; departments: Department[]; onChanged: () => void }) {
  if (!lib) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const list = [...lib.workspaces].sort((a, b) => b.createdAt - a.createdAt);
  const run = async (fn: () => Promise<void>, msg: string) => {
    try { await fn(); toast.success(msg); onChanged(); } catch { toast.error("Could not save — app storage is unavailable."); }
  };
  return (
    <section className="bento-glass overflow-x-auto rounded-2xl">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/60 text-xs uppercase tracking-wider text-muted-foreground">
          <tr><th className="p-3">Workspace</th><th className="p-3">Department</th><th className="p-3">Sheets</th><th className="p-3">Created</th><th className="p-3">Password</th><th className="p-3 text-right">Actions</th></tr>
        </thead>
        <tbody>
          {list.map((w) => (
            <tr key={w.id} className="border-t border-border">
              <td className="p-3 font-medium">{w.name}</td>
              <td className="p-3">
                <select aria-label={`Department of ${w.name}`} className="rounded-md border border-input bg-background px-2 py-1 text-sm" value={w.department ?? DEFAULT_DEPARTMENT}
                  onChange={(e) => run(() => setWorkspaceDepartment(w.id, e.target.value), `"${w.name}" moved to ${e.target.value}`)}>
                  {[...new Set([...departments.map((d) => d.name), w.department ?? DEFAULT_DEPARTMENT])].map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </td>
              <td className="p-3 tabular-nums">{spreadsheetsOf(lib, w.id).length}</td>
              <td className="p-3 text-muted-foreground">{new Date(w.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
              <td className="p-3">{w.lock ? <span className="flex items-center gap-1 text-xs"><Lock className="size-3" /> Locked</span> : <span className="text-xs text-muted-foreground">Open</span>}</td>
              <td className="space-x-1 whitespace-nowrap p-3 text-right">
                {w.lock && <Button size="sm" variant="outline" onClick={() => run(() => setWorkspaceLock(w.id, undefined), `Removed the password from "${w.name}"`)}><Unlock /> Remove password</Button>}
                <Button size="sm" variant="destructive" onClick={() => { void askConfirm({ title: `Delete "${w.name}"?`, description: "Every spreadsheet in this workspace will be deleted. This cannot be undone.", confirmLabel: "Delete", destructive: true }).then((ok) => { if (ok) void run(() => deleteWorkspace(w.id), `Deleted "${w.name}"`); }); }}><Trash2 /> Delete</Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.length && <p className="p-6 text-center text-sm text-muted-foreground">No workspaces yet.</p>}
    </section>
  );
}

function DepartmentsAdmin({ departments, lib, onChange, onRetagged }: { departments: Department[]; lib: Library | null; onChange: (next: Department[]) => void; onRetagged: () => void }) {
  const [selected, setSelected] = useState<string>("");
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const current = departments.find((d) => d.id === selected) ?? departments[0];
  const patch = (f: Partial<Department>) => { if (current) onChange(departments.map((d) => (d.id === current.id ? { ...d, ...f } : d))); };
  const usage = (name: string) => lib?.workspaces.filter((w) => (w.department ?? DEFAULT_DEPARTMENT).toLowerCase() === name.toLowerCase()).length ?? 0;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDuplicateDepartment(departments, newName)) { toast.error("That department already exists."); return; }
    const id = uid();
    const next = addDepartment(departments, newName, id);
    if (next === departments) return;
    onChange(next); setSelected(id); setNewName("");
  };

  return (
    <div className="grid gap-4 md:grid-cols-[260px_1fr]">
      <section className="bento-glass space-y-3 rounded-2xl p-4">
        <p className="bento-label">Departments</p>
        <ul className="space-y-1">
          {departments.map((d) => (
            <li key={d.id}>
              {renaming === d.id ? (
                <form onSubmit={(e) => {
                  e.preventDefault();
                  const v = (new FormData(e.currentTarget).get("name") as string).trim();
                  if (v && v !== d.name && !isDuplicateDepartment(departments, v, d.id)) {
                    onChange(departments.map((x) => (x.id === d.id ? { ...x, name: v } : x)));
                    // Keep tagged workspaces pointing at the renamed department.
                    const tagged = lib?.workspaces.filter((w) => (w.department ?? DEFAULT_DEPARTMENT).toLowerCase() === d.name.toLowerCase()) ?? [];
                    void Promise.all(tagged.map((w) => setWorkspaceDepartment(w.id, v))).then(onRetagged);
                  }
                  setRenaming(null);
                }}><Input name="name" autoFocus defaultValue={d.name} onBlur={(e) => e.currentTarget.form?.requestSubmit()} /></form>
              ) : (
                <div className={`group flex items-center gap-1 rounded-md px-2 py-1.5 ${current?.id === d.id ? "bg-accent text-accent-foreground" : "hover:bg-muted"}`}>
                  <button className="flex-1 truncate text-left text-sm" onClick={() => setSelected(d.id)}>{d.name} <span className="text-xs text-muted-foreground">· {usage(d.name)} ws</span></button>
                  <button aria-label={`Rename ${d.name}`} className="p-1 text-muted-foreground hover:text-foreground" onClick={() => setRenaming(d.id)}><Pencil className="size-3.5" /></button>
                  <button aria-label={`Delete ${d.name}`} className="p-1 text-muted-foreground hover:text-destructive" onClick={() => {
                    if (usage(d.name)) { toast.error("Move its workspaces to another department first."); return; }
                    void askConfirm({ title: `Delete the "${d.name}" department?`, description: "Its process list will be deleted too.", confirmLabel: "Delete", destructive: true }).then((ok) => { if (ok) onChange(departments.filter((x) => x.id !== d.id)); });
                  }}><Trash2 className="size-3.5" /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="flex gap-2">
          <Input aria-label="New department name" placeholder="New department" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <Button type="submit" size="icon" disabled={!newName.trim()} aria-label="Add department"><Plus /></Button>
        </form>
      </section>
      <section className="bento-glass space-y-3 rounded-2xl p-5">
        {current ? (
          <>
            <h2 className="text-xl font-semibold">{current.name}</h2>
            <Tabs defaultValue="processes" key={current.id}>
              <TabsList className="h-auto flex-wrap">
                <TabsTrigger value="processes">Process list</TabsTrigger><TabsTrigger value="templates">Style templates</TabsTrigger>
                <TabsTrigger value="standard">Standard processes</TabsTrigger><TabsTrigger value="extra">Extra processes</TabsTrigger>
              </TabsList>
              <TabsContent value="processes" className="space-y-3">
                <p className="text-sm text-muted-foreground">Shared by every workspace in this department. Comes with the built-in list. Default Pax and Quantity fill in when a process is picked in a sheet.</p>
                {!!current.suggested?.length && <section aria-label="Suggested processes" className="space-y-2 rounded-lg border border-warn/60 bg-warn/10 p-3">
                  <p className="flex items-center gap-2 text-sm font-semibold"><Lightbulb className="size-4" />Suggested from sheets · {current.suggested.length}</p>
                  <p className="text-xs text-muted-foreground">Sheets used these processes, which aren't in the list yet. Fix the name, machine, Pax or Qty here, then add it to put it at the end of its section.</p>
                  <ul className="space-y-1">{current.suggested.map((s, i) => <SuggestionRow key={i} suggestion={s}
                    taken={(name) => current.catalog.some((c) => c.section === s.section && c.name.replace(/\s+/g, " ").trim().toLowerCase() === name.replace(/\s+/g, " ").trim().toLowerCase())}
                    onEdit={(edit) => onChange(departments.map((d) => (d.id === current.id ? updateSuggestion(d, i, edit) : d)))}
                    onAdd={(edit) => { onChange(departments.map((d) => (d.id === current.id ? acceptSuggestion(updateSuggestion(d, i, edit), i) : d))); toast.success(`Added "${edit.name?.trim() || s.name}"`); }}
                    onDismiss={() => onChange(departments.map((d) => (d.id === current.id ? dismissSuggestion(d, i) : d)))} />)}</ul>
                </section>}
                <ProcessCatalog catalog={current.catalog} onChange={(catalog) => onChange(departments.map((d) => (d.id === current.id ? withCatalog(d, catalog) : d)))} />
              </TabsContent>
              <TabsContent value="templates" className="space-y-3">
                <p className="text-sm text-muted-foreground">Ready-made styles: pick Strobel or Bonding and switch on the extra processes it needs. Sheets started from a template get its processes in order.</p>
                <StyleTemplatesAdmin templates={current.templates} standards={current.standards} catalog={current.catalog} onChange={(templates) => patch({ templates })} />
              </TabsContent>
              <TabsContent value="standard" className="space-y-3">
                <p className="text-sm text-muted-foreground">The standard process order for each construction. Templates and new sheets always use the latest order. Reset to defaults brings back the in-app order.</p>
                <StandardProcessesAdmin standards={current.standards} catalog={current.catalog} onChange={(standards) => patch({ standards })} />
              </TabsContent>
              <TabsContent value="extra" className="space-y-3">
                <p className="text-sm text-muted-foreground">Named extra processes for Strobel or Bonding. Each one holds one or more groups — every group places its processes before or after its own standard process, and switching the extra on adds them all.</p>
                <ExtraProcessesAdmin standards={current.standards} catalog={current.catalog} onChange={(standards) => patch({ standards })} />
              </TabsContent>
            </Tabs>
          </>
        ) : <p className="text-sm text-muted-foreground">Add a department to start its process list.</p>}
      </section>
    </div>
  );
}

type SuggestionDraft = { name: string; machine: string; pax: string; qty: string };
const draftOf = (s: SuggestedProcess): SuggestionDraft => ({ name: s.name, machine: s.machine, pax: s.pax === undefined ? "" : String(s.pax), qty: s.qty ?? "" });
const editOf = (d: SuggestionDraft): SuggestionEdit => {
  const pax = d.pax.trim() === "" ? undefined : Number(d.pax);
  return { name: d.name, machine: d.machine, pax: pax !== undefined && Number.isFinite(pax) && pax >= 0 ? pax : undefined, qty: d.qty };
};

/** One process a sheet suggested: editable in place (saved when a field is left), then added or dismissed. */
function SuggestionRow({ suggestion: s, taken, onEdit, onAdd, onDismiss }: {
  suggestion: SuggestedProcess; taken: (name: string) => boolean; onEdit: (edit: SuggestionEdit) => void; onAdd: (edit: SuggestionEdit) => void; onDismiss: () => void;
}) {
  const [draft, setDraft] = useState(() => draftOf(s));
  useEffect(() => setDraft(draftOf(s)), [s]);
  const changed = (d: SuggestionDraft) => d.name !== s.name || d.machine !== s.machine || d.pax !== (s.pax === undefined ? "" : String(s.pax)) || d.qty !== (s.qty ?? "");
  const commit = () => { if (!draft.name.trim()) setDraft(draftOf(s)); else if (changed(draft)) onEdit(editOf(draft)); };
  const keys = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
    if (e.key === "Escape") { setDraft(draftOf(s)); }
  };
  const label = draft.name.trim() || s.name;
  const inList = taken(label);
  const field = { onBlur: commit, onKeyDown: keys, className: "h-8 text-sm" };
  return <li className="space-y-1 rounded-md bg-background px-2 py-1.5 text-sm">
    <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[4rem_2fr_1.5fr_4.5rem_4.5rem_auto]">
      <span className="text-xs font-semibold text-muted-foreground">{s.section === "inline" ? "In-Line" : "Packing"}</span>
      <Input {...field} aria-label={`Name of suggested process ${s.name}`} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <Input {...field} aria-label={`Machine of suggested process ${s.name}`} placeholder="MANUAL" value={draft.machine} onChange={(e) => setDraft({ ...draft, machine: e.target.value })} />
      <Input {...field} aria-label={`Pax of suggested process ${s.name}`} type="number" min={0} step="any" placeholder={String(DEFAULT_PAX)} value={draft.pax} onChange={(e) => setDraft({ ...draft, pax: e.target.value })} />
      <Input {...field} aria-label={`Qty of suggested process ${s.name}`} placeholder={defaultQty(draft.machine) || "—"} value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value })} />
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" disabled={inList || !draft.name.trim()} aria-label={`Add ${label} to the list`} onMouseDown={(e) => e.preventDefault()} onClick={() => onAdd(editOf(draft))}><Plus />Add</Button>
        <Button size="icon" variant="ghost" aria-label={`Dismiss ${label}`} onMouseDown={(e) => e.preventDefault()} onClick={onDismiss}><X /></Button>
      </div>
    </div>
    {inList && <p className="text-xs text-muted-foreground">"{label}" is already in the {s.section === "inline" ? "In-Line" : "Packing"} list. Rename it or dismiss it.</p>}
  </li>;
}
