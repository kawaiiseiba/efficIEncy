<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Codebase inspection
- For analysis and implementation, prioritize `src/`, `src-tauri/`, `package.json`, project configuration files, and database/persistence modules; follow imports and call paths only as needed for the task.
- Do not read the repository indiscriminately. Avoid spending context on `node_modules/`, `dist/`, build artifacts, generated files, and `.git/`; inspect them only when the task specifically requires it.

## Workflow
1. **Feature planning:** Ask Codex to investigate before implementing.
2. **Implementation:** Make focused changes.
3. **Verification:** Run relevant tests, inspect errors, and review diffs.
4. **Knowledge updates:** Update `AGENTS.md` when architectural decisions change.

## Project rules
- Line-balance formulas and the Alt-select balancing live in src/lib/line.ts (covered by src/test/line.test.ts); UI and Excel export must call them, never re-implement.
- Bottleneck identification uses bottleneckProcessIds in src/lib/line.ts for both grid and Excel; export applies coral beneath support Pax colors and import ignores that reserved tint to avoid false support tags.
- Data persists only in the browser (no backend, no auth) by user requirement: src/lib/storage.ts owns IndexedDB reads/writes (a workspace library record plus per-spreadsheet entries), debounced autosave, flush on hide/unload, the per-spreadsheet synchronous localStorage recovery journal, and the one-time move of older data into a default workspace; components never touch storage directly.
- Workspace/spreadsheet library rules (month categories, grouping, renames, membership) live in src/lib/workspaces.ts (covered by src/test/workspaces.test.ts); the spreadsheet route opens a spreadsheet only through its owning workspace, and the editor navbar exists only on that route so the home and workspace pages stay separate.
- Shared-operator tags use sharedRemark in line.ts, always pair exactly two processes, and never change Pax; the UI rejects larger selections and attempts to extend an existing pair. Support movement stores stable donor/receiver process ids. The grid derives current process numbers from those ids, while editable Remarks stay user-authored and Excel composes legacy-compatible notes only on export. Legacy shared annotations remain removable without restoring manpower.
- Editable process-grid navigation uses src/lib/cell-navigation.ts, shared by inputs and date triggers, to keep keyboard movement consistent.
- Image upload, paste, drop, preview and delete live in ImageBox (src/components/StylePhoto.tsx), reused by the style photo and the default logo, so callers stay thin.
- Sheet-name rules (automatic name, custom lock, app and Excel length limits) live in src/lib/line.ts (covered by src/test/sheet-name.test.ts); tabs and Excel export call sheetNameOf. Export shortens tabs to Excel's limit and stores full names in a hidden sheet that import reads back, so long names survive a round-trip.
- The export logo and department process catalogs are app-wide admin settings (loadAdminSettings in storage.ts); spreadsheets only read them, so every sheet everywhere stays consistent.
- Export writes every style tab into a single workbook (exportWorkbook in src/lib/excel.ts); sheet-name uniqueness across those sheets comes from uniqueSheetName in src/lib/line.ts.
- Excel support import/export lives in src/lib/excel.ts; Pax-first row fallback groups identical non-neutral fills per sheet, retaining original colors and current Pax. UI and export use the latest support through src/lib/line.ts so imported and native markings stay consistent.
- Catalog ids, defaults, renumbering, matching, export: src/lib/process-catalog.ts (built-in list: built-in-processes.ts). Department catalog edits use withCatalog (departments.ts) so route steps follow reorders.
- ProcessCatalog owns catalog management and batch selection; ProcessNameInput owns portaled name suggestions so the scrollable sheet cannot clip them.
- Horizontal arrows in text cells remain native caret actions via isTextCaretKey in cell-navigation.ts; suggestion Up/Down/Enter takes priority only while the matching list is open.
- Spreadsheet controls and settings remain available with zero sheets; create/import alone add sheets so closing the last tab never recreates one.
- Footer sign-off belongs to the workspace (WorkspaceMeta.footer, edited only on the workspace page); its Prepared by is the default sign-off name for new and imported spreadsheets, set in WorkspaceSetup or asked once through NameDialog (setWorkspacePreparedBy) when blank, so the workspace summary grid never expands for that prompt, and adopted from the latest spreadsheet when missing; each spreadsheet keeps its own Prepared by in its footer entry. sheetFooter in src/lib/footer-signoff.ts merges them for display and export so sheets never edit sign-off.
- Before/After projections, mode eligibility, baseline synchronization and balancing live in line.ts; canonical rows retain baseline Pax and replay support groups after baseline edits so views cannot drift. SheetCompare compares those projections through comparison.ts, never separate sheets.
- Excel export scope lives in excel.ts: Baseline only, After only, or Both (visible After plus adjacent hidden Before). Chunked metadata restores status without duplicate app tabs; After-only imports set baselineMissing, disable Baseline/revert/delete, and open stopped.
- Sheet tools (duplicateStyle, moveProcess, moveSheet, setSheetHidden, nearestVisible) live in line.ts (sheet-tools.test.ts) so menus, keys and drag share one rule; SheetTabs.tsx draws tabs and the All sheets list with one shared menu and drag.
- Excel dates are read with parseExcelDate in src/lib/excel.ts and written from the ISO string, never via local-time Date parsing, so imports keep the calendar day shown in the sheet.
- Workspace password rules (salted PBKDF2 lock, no bypass code) live in src/lib/workspace-lock.ts (covered by src/test/workspace-lock.test.ts); only the admin page removes locks or deletes workspaces. Unlock/view-only access stays in page memory (accessOf); view-only makes LineBalancer refuse edits.
- Page surfaces use the bento*/sheet-frame utilities in src/styles.css, not per-component borders, for consistency.
- Fixed-layout process table; long names widen ProcessNameCell itself, so columns never resize.
- Background animation: NetworkParticles.tsx, a pointer-events-none canvas paused when hidden.
- Loaders hand off by callback (IntroSplash onReveal; SpreadsheetLoader awaits onReady).
- Global hotkeys live in __root and match KeyboardEvent.code (works with macOS Alt).

- Admin gate (hash-only, on /credits): src/lib/admin.ts; departments in departments.ts.
- New workspaces/sheets are set up in-page, never popups (WorkspaceSetup, NewSheetPanel).

- Line-balance session rules (play/pause/stop, revertBalance, deleteBalance) live in line.ts (balance-session, balance-revert tests); BalanceControls.tsx renders them in KpiStrip and KpiBar.
- Both sheet modes keep identical layout (hide, never remove, controls); GraphsPanel previews Before/After locally; document text: document-view.ts.
- Downtime Record rules (compact date/time normalization, Tab input order, category 1-8 shortcuts and minutes/lunch/summaries): src/lib/downtime.ts; row category focus and modal handoff live in DowntimePage.tsx.

- Tauri desktop update UI/version badge lives in src/components/UpdateManager.tsx; signed updater checks/install use the Tauri updater plugin. Release history is fetched by src/lib/github-releases.ts for src/routes/whats-new.tsx. The Tauri static SPA build uses vite.tauri.config.ts via build:tauri; keep vite.config.ts for the web/Nitro build. Release/signing setup is documented in docs/updater.md. Never commit the updater private key.
