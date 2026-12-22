# Graph Report - tool-application-farm  (2026-12-22)

## Corpus Check
- 23 files · ~15,242 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: (none) 1, .ico 1)

## Summary
- 193 nodes · 292 edges · 12 communities (11 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `5f8d907b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- MainApp.tsx
- package.json
- MainApp
- build-code-graph.mjs
- compilerOptions
- tool-application-farm code graph
- layout.tsx
- scripts
- AdminSpreadsheet
- tool-application-farm — agent notes
- README.md

## God Nodes (most connected - your core abstractions)
1. `MainApp()` - 34 edges
2. `compilerOptions` - 16 edges
3. `lucide-react` - 9 edges
4. `react` - 9 edges
5. `AdminSpreadsheet()` - 8 edges
6. `scripts` - 6 edges
7. `buildGraph()` - 6 edges
8. `PermissionSelector()` - 6 edges
9. `BaseEntity` - 6 edges
10. `User` - 6 edges

## Surprising Connections (you probably didn't know these)
- `Home()` --calls--> `MainApp()`  [EXTRACTED]
  src/app/page.tsx → src/components/MainApp.tsx
- `MainApp()` --calls--> `AdminSpreadsheet()`  [EXTRACTED]
  src/components/MainApp.tsx → src/components/Shared/AdminSpreadsheet.tsx
- `MainApp()` --calls--> `LayoutWrapper()`  [EXTRACTED]
  src/components/MainApp.tsx → src/components/Shared/LayoutWrapper.tsx
- `MainApp()` --calls--> `LoginScreen()`  [EXTRACTED]
  src/components/MainApp.tsx → src/components/Shared/LoginScreen.tsx
- `MainApp()` --calls--> `Modal()`  [EXTRACTED]
  src/components/MainApp.tsx → src/components/Shared/Modal.tsx

## Import Cycles
- None detected.

## Communities (12 total, 1 thin omitted)

### Community 0 - "MainApp.tsx"
Cohesion: 0.09
Nodes (31): lucide-react@^0.561.0, react@19.2.1, firebase, lucide-react, react, ActiveTab, TOOL_ICONS, Props (+23 more)

### Community 1 - "package.json"
Cohesion: 0.07
Nodes (36): eslintConfig, dependencies, @dnd-kit/core@^6.3.1, @dnd-kit/sortable@^10.0.0, @dnd-kit/utilities@^3.2.2, firebase@^12.7.0, react-dom@19.2.1, devDependencies (+28 more)

### Community 2 - "MainApp"
Cohesion: 0.10
Nodes (16): Home(), formatLastSeen(), getLastSeenMs(), getToolIcon(), MainApp(), handleCategoryOrderChange(), handleCategorySave(), handleGroupSave() (+8 more)

### Community 3 - "build-code-graph.mjs"
Cohesion: 0.13
Nodes (17): buildGraph(), collectFiles(), [command, term], describe(), findNodes(), graphPath, loadGraph(), outDir (+9 more)

### Community 4 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 5 - "tool-application-farm code graph"
Cohesion: 0.20
Nodes (9): Environment variables read (names only), Files, Firestore paths accessed, Hub nodes (highest degree — change with care), Import graph (internal), Query commands (preferred over reading graph.json whole), Stats, tool-application-farm code graph (+1 more)

### Community 6 - "layout.tsx"
Cohesion: 0.20
Nodes (6): nextConfig, next@16.0.10, next, geistMono, geistSans, metadata

### Community 7 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, graph:code, lint, start

### Community 8 - "AdminSpreadsheet"
Cohesion: 0.47
Nodes (4): AdminSpreadsheet(), getUnique(), getVal(), handleExportCSV()

### Community 9 - "tool-application-farm — agent notes"
Cohesion: 0.50
Nodes (3): Project facts, Read the code graph before reading code, tool-application-farm — agent notes

### Community 10 - "README.md"
Cohesion: 0.50
Nodes (3): Deploy on Vercel, Getting Started, Learn More

## Knowledge Gaps
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `MainApp()` connect `MainApp` to `MainApp.tsx`, `AdminSpreadsheet`?**
  _High betweenness centrality (0.128) - this node is a cross-community bridge._
- **Should `MainApp.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.0898989898989899 - nodes in this community are weakly interconnected._
- **Why does `next` connect `layout.tsx` to `package.json`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07152496626180836 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `MainApp.tsx` to `package.json`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **Should `MainApp` be split into smaller, more focused modules?**
  _Cohesion score 0.09971509971509972 - nodes in this community are weakly interconnected._
- **Should `build-code-graph.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._