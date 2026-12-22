# tool-application-farm code graph

Generated: 2026-12-22T12:38:33.304Z by `npm run graph:code` (scripts/build-code-graph.mjs).

## Why this exists

Query this graph before reading whole source files. It answers "where is X defined,
who calls/renders X, what does X touch" in a few hundred tokens instead of loading
large files (MainApp.tsx alone is ~73 KB) into context. The graph is an index,
not the source of truth: verify exact lines before editing, and regenerate after
code changes with `npm run graph:code`.

## Query commands (preferred over reading graph.json whole)

```bash
node scripts/build-code-graph.mjs def MainApp        # definition + who references it
node scripts/build-code-graph.mjs callers ToolRenderer
node scripts/build-code-graph.mjs query login        # fuzzy node search + neighbors
node scripts/build-code-graph.mjs affected User      # dependents + dependencies
```

## Stats

- Source files: 15, lines: 1880, bytes: 104247 (~29785 tokens if read whole)
- Graph: 91 nodes, 150 edges
- A single def/callers query typically returns < 500 tokens.

## Files

| File | Lines | Bytes | Top-level symbols |
| --- | ---: | ---: | --- |
| eslint.config.mjs | 19 | 465 | eslintConfig |
| next.config.ts | 13 | 229 | nextConfig |
| postcss.config.js | 6 | 82 | - |
| src/app/layout.tsx | 35 | 681 | geistSans, geistMono, metadata, RootLayout |
| src/app/page.tsx | 5 | 101 | Home |
| src/components/MainApp.tsx | 1210 | 72734 | ActiveTab, PRESENCE_HEARTBEAT_MS, PRESENCE_ONLINE_WINDOW_MS, TOOL_ICONS, getToolIcon, getLastSeenMs, formatLastSeen, roleLabel, SortableToolItem, NavButton, MainApp |
| src/components/Shared/AdminSpreadsheet.tsx | 155 | 9443 | Props, AdminSpreadsheet |
| src/components/Shared/LayoutWrapper.tsx | 19 | 1363 | Props, LayoutWrapper |
| src/components/Shared/LoginScreen.tsx | 107 | 5164 | LoginScreenProps, LoginScreen |
| src/components/Shared/Modal.tsx | 35 | 1463 | ModalProps, Modal |
| src/components/Shared/Selectors.tsx | 137 | 7721 | PermissionSelectorProps, PermissionSelector, MemberSelectorProps, MemberSelector |
| src/components/Shared/ToolRenderer.tsx | 45 | 2172 | ToolRendererProps, ToolRenderer |
| src/lib/firebase.ts | 19 | 797 | firebaseConfig, app, auth, db, appId |
| src/types/index.ts | 52 | 1091 | Role, BaseEntity, User, Group, Category, Tool, Column |
| tailwind.config.ts | 23 | 741 | config |

## Hub nodes (highest degree — change with care)

- MainApp [function] (src/components/MainApp.tsx:122) — degree 75
- src/components/MainApp.tsx [file] (src/components/MainApp.tsx) — degree 27
- User [interface] (src/types/index.ts:11) — degree 17
- Tool [interface] (src/types/index.ts:33) — degree 14
- src/types/index.ts [file] (src/types/index.ts) — degree 12
- src/lib/firebase.ts [file] (src/lib/firebase.ts) — degree 9
- getLastSeenMs [const] (src/components/MainApp.tsx:64) — degree 8
- Modal [component-or-function] (src/components/Shared/Modal.tsx:12) — degree 8
- src/components/Shared/Selectors.tsx [file] (src/components/Shared/Selectors.tsx) — degree 8
- src/app/layout.tsx [file] (src/app/layout.tsx) — degree 7
- formatLastSeen [const] (src/components/MainApp.tsx:72) — degree 7
- NavButton [component-or-function] (src/components/MainApp.tsx:116) — degree 7
- lucide-react [external-module] — degree 7
- react [external-module] — degree 7
- firebaseConfig [const] (src/lib/firebase.ts:6) — degree 7
- BaseEntity [interface] (src/types/index.ts:6) — degree 7
- Group [interface] (src/types/index.ts:20) — degree 7
- Category [interface] (src/types/index.ts:26) — degree 7
- src/components/Shared/AdminSpreadsheet.tsx [file] (src/components/Shared/AdminSpreadsheet.tsx) — degree 6
- src/components/Shared/ToolRenderer.tsx [file] (src/components/Shared/ToolRenderer.tsx) — degree 6

## Firestore paths accessed

- `artifacts/{appId}/public/data/tools/{tool}` — MainApp @ src/components/MainApp.tsx:192, src/components/MainApp.tsx:352
- `artifacts/{appId}/public/data/users` — MainApp @ src/components/MainApp.tsx:263, src/components/MainApp.tsx:362
- `artifacts/{appId}/public/data/{c}` — MainApp @ src/components/MainApp.tsx:294
- `artifacts/{appId}/public/data/categories` — MainApp @ src/components/MainApp.tsx:295
- `artifacts/{appId}/public/data/tools` — MainApp @ src/components/MainApp.tsx:299
- `artifacts/{appId}/public/data/users/{currentUser}` — MainApp @ src/components/MainApp.tsx:312, src/components/MainApp.tsx:583, src/components/MainApp.tsx:603
- `artifacts/{appId}/public/data/users/{user}` — MainApp @ src/components/MainApp.tsx:342
- `artifacts/{appId}/public/data/{colName}` — MainApp @ src/components/MainApp.tsx:387
- `artifacts/{appId}/public/data/{colName}/{id}` — MainApp @ src/components/MainApp.tsx:533

## Environment variables read (names only)

- NEXT_PUBLIC_FIREBASE_API_KEY
- NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
- NEXT_PUBLIC_FIREBASE_PROJECT_ID
- NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
- NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
- NEXT_PUBLIC_FIREBASE_APP_ID
- NEXT_PUBLIC_APP_ID_NAMESPACE

## Import graph (internal)

- src/app/page.tsx -> src/components/MainApp.tsx
- src/components/MainApp.tsx -> src/components/Shared/AdminSpreadsheet.tsx
- src/components/MainApp.tsx -> src/components/Shared/LayoutWrapper.tsx
- src/components/MainApp.tsx -> src/lib/firebase.ts
- src/components/MainApp.tsx -> src/components/Shared/LoginScreen.tsx
- src/components/MainApp.tsx -> src/components/Shared/Modal.tsx
- src/components/MainApp.tsx -> src/components/Shared/ToolRenderer.tsx
- src/components/MainApp.tsx -> src/types/index.ts
- src/components/MainApp.tsx -> src/components/Shared/Selectors.tsx
- src/components/Shared/AdminSpreadsheet.tsx -> src/types/index.ts
- src/components/Shared/Selectors.tsx -> src/types/index.ts
- src/components/Shared/ToolRenderer.tsx -> src/types/index.ts
