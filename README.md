# efficIEncy — IE Workspace

**efficIEncy** is an Industrial Engineering workspace for production teams. It brings together tools for balancing assembly lines and recording shop-floor downtime, with workspaces to organize related spreadsheets and audits.

## Apps

### Line Balancer

Build and organize production-line sheets by workspace. The Line Balancer helps industrial engineers:

- Model processes, cycle times, operators (Pax), machines, quantities, and remarks.
- Calculate line-balance metrics such as manpower, hourly output, UPPH, SMV, loading, and bottlenecks.
- Balance workloads and compare Before and After projections.
- Compare sheets and review process-level changes.
- Import and export Excel workbooks, including multiple sheets and balance status.

### Downtime Record

Record production stoppages by week, building, and line. Categorize downtime, review event details, and use summaries to spot recurring losses and major issues.

## Data and privacy

App data is stored locally in the browser using IndexedDB, with a local recovery journal for unsaved changes. There is no application backend or account login. Data is specific to the browser and device profile where it was entered; use Excel export to keep a portable copy of line-balancing workbooks.

## Desktop app updates

The Tauri desktop app checks GitHub Releases at startup and prompts before installing a signed update. Choose **Update now** to download and install it, or **Later** to keep a floating reminder until you update. Open **What’s new** in the top navigation to browse release notes; the current app version is shown in the bottom-left corner. See [docs/updater.md](./docs/updater.md) for signing setup, release publishing, and first-install details.
