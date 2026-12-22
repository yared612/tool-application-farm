# tool-application-farm — agent notes

## Read the code graph before reading code

This repo ships a code graph so assistants can locate code without loading
whole files (especially `src/components/MainApp.tsx`, ~73 KB) into context.

Before grepping or reading source files to understand structure, query:

```bash
node scripts/build-code-graph.mjs def <SymbolName>       # where defined + referrers
node scripts/build-code-graph.mjs callers <SymbolName>   # who calls/renders it
node scripts/build-code-graph.mjs query <keyword>        # fuzzy search + neighbors
node scripts/build-code-graph.mjs affected <SymbolName>  # dependents + dependencies
```

- `docs/code-graph/GRAPH_REPORT.md` is the compact overview (files, hub
  nodes, Firestore paths, env var names, internal import graph).
- Do not read `docs/code-graph/graph.json` or `graph.html` whole into
  context; use the query commands above. `graph.html` is for humans.
- The graph is an index, not the source of truth. Verify exact lines in the
  source before editing.
- After changing code, regenerate and commit the graph with the change:
  `npm run graph:code`

## Graphify cross-check

Graphify (tree-sitter AST) also indexes this repo. Its output lives in
`graphify-out/` (gitignored, regenerate locally); a snapshot report is kept at
`docs/code-graph/GRAPHIFY_REPORT.md`.

```bash
graphify update .                 # rebuild graphify-out/ (no LLM, no API cost)
graphify def MainApp              # definition file:line
graphify explain ToolRenderer     # node + connections
graphify query "<question>"       # BFS over the graph, token-budgeted
```

In Muse's environment the CLI is at
`~/workspace/tools/graphify-venv/bin/graphify`. Cross-check findings between
the two graphs when they disagree, and trust the source over both.

## Project facts

- Next.js + React + Firebase Auth/Firestore; production branch is `master`
  (Vercel, https://apoworks.tw). Pushing to `master` deploys production.
- Environment variable names are listed in the code graph report; never
  commit values or paste secrets into chat.
