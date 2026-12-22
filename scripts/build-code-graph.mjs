#!/usr/bin/env node
/**
 * Dependency-free code graph builder + query tool for tool-application-farm.
 *
 * Purpose: let an AI assistant (or a human) locate definitions, callers and
 * impact areas by querying a small graph instead of reading whole source
 * files into context. The graph is an index, not the source of truth:
 * always verify exact lines in the source before editing.
 *
 * Usage:
 *   node scripts/build-code-graph.mjs            # build docs/code-graph/*
 *   node scripts/build-code-graph.mjs def MainApp
 *   node scripts/build-code-graph.mjs callers ToolRenderer
 *   node scripts/build-code-graph.mjs query login
 *   node scripts/build-code-graph.mjs affected User
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'docs', 'code-graph');
const graphPath = path.join(outDir, 'graph.json');
const SOURCE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs']);
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', 'docs', 'graphify-out', 'out', 'build', 'coverage']);

function collectFiles(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collectFiles(path.join(dir, entry.name), acc);
    } else if (SOURCE_EXT.has(path.extname(entry.name))) {
      acc.push(path.join(dir, entry.name));
    }
  }
  return acc;
}

function rel(p) {
  return path.relative(root, p).split(path.sep).join('/');
}

function resolveImport(fromFile, spec, fileSet) {
  let base = null;
  if (spec.startsWith('@/')) base = path.join(root, 'src', spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const candidates = [
    base,
    ...['.ts', '.tsx', '.js', '.jsx', '.mjs'].map((e) => base + e),
    ...['index.ts', 'index.tsx', 'index.js'].map((e) => path.join(base, e)),
  ];
  for (const c of candidates) if (fileSet.has(c)) return c;
  return null;
}

const SYMBOL_PATTERNS = [
  { kind: 'function', re: /^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'component-or-function', re: /^(?:export\s+)?(?:default\s+)?const\s+([A-Z][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\(|function\b|React\.|forwardRef|memo\b)/ },
  { kind: 'hook-or-function', re: /^(?:export\s+)?const\s+(use[A-Z][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?\(/ },
  { kind: 'interface', re: /^(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'type', re: /^(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=/ },
  { kind: 'class', re: /^(?:export\s+)?(?:default\s+)?class\s+([A-Za-z_$][\w$]*)/ },
  { kind: 'const', re: /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=/ },
];

function buildGraph() {
  const files = [
    ...collectFiles(path.join(root, 'src')),
    ...fs.readdirSync(root)
      .filter((n) => SOURCE_EXT.has(path.extname(n)))
      .map((n) => path.join(root, n)),
  ].sort();
  const fileSet = new Set(files);
  const nodes = new Map();
  const edges = new Map();
  const fileStats = [];

  const addNode = (id, data) => {
    if (!nodes.has(id)) nodes.set(id, { id, ...data });
    return nodes.get(id);
  };
  const addEdge = (source, target, relation, file, line) => {
    if (source === target) return;
    const key = `${source}|${target}|${relation}`;
    const existing = edges.get(key);
    if (existing) {
      existing.count += 1;
      if (existing.locations.length < 5) existing.locations.push(`${file}:${line}`);
    } else {
      edges.set(key, { source, target, relation, count: 1, locations: [`${file}:${line}`] });
    }
  };

  // Pass 1: files, symbols, imports.
  const parsed = [];
  const symbolByName = new Map(); // name -> [symbolIds]
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n');
    const fileRel = rel(file);
    const fileId = `file:${fileRel}`;
    addNode(fileId, { label: fileRel, kind: 'file', file: fileRel, lines: lines.length, bytes: Buffer.byteLength(text) });
    fileStats.push({ file: fileRel, lines: lines.length, bytes: Buffer.byteLength(text), symbols: [] });

    const symbols = [];
    lines.forEach((lineText, i) => {
      for (const { kind, re } of SYMBOL_PATTERNS) {
        const m = lineText.match(re);
        if (m) {
          const name = m[1];
          if (!symbols.some((s) => s.name === name)) {
            const id = `symbol:${fileRel}#${name}`;
            symbols.push({ id, name, kind, line: i + 1 });
            addNode(id, { label: name, kind, file: fileRel, line: i + 1 });
            addEdge(fileId, id, 'defines', fileRel, i + 1);
            if (!symbolByName.has(name)) symbolByName.set(name, []);
            symbolByName.get(name).push(id);
            fileStats[fileStats.length - 1].symbols.push(name);
          }
          break;
        }
      }
    });
    symbols.sort((a, b) => a.line - b.line);
    symbols.forEach((s, i) => {
      s.endLine = i + 1 < symbols.length ? symbols[i + 1].line - 1 : lines.length;
    });

    const imports = [];
    const importRe = /import\s+(?:type\s+)?(?:([\s\S]*?)\s+from\s+)?['"]([^'"]+)['"]/g;
    let m;
    while ((m = importRe.exec(text)) !== null) {
      const clause = (m[1] || '').trim();
      const spec = m[2];
      const line = text.slice(0, m.index).split('\n').length;
      const targetFile = resolveImport(file, spec, fileSet);
      const targetId = targetFile ? `file:${rel(targetFile)}` : `module:${spec}`;
      if (!targetFile) addNode(targetId, { label: spec, kind: 'external-module' });
      addEdge(fileId, targetId, 'imports', fileRel, line);
      const names = [];
      const named = clause.match(/\{([\s\S]*)\}/);
      if (named) {
        for (const part of named[1].split(',')) {
          const cleaned = part.trim().replace(/^type\s+/, '');
          if (!cleaned) continue;
          const [orig, alias] = cleaned.split(/\s+as\s+/).map((s) => s.trim());
          names.push({ orig, local: alias || orig });
        }
      }
      const defaultName = clause.replace(/\{[\s\S]*\}/, '').replace(/,/g, ' ').trim().split(/\s+/)[0];
      if (defaultName && defaultName !== 'type') names.push({ orig: 'default', local: defaultName });
      imports.push({ spec, targetFile: targetFile ? rel(targetFile) : null, names, line });
    }

    const defaultMatch = text.match(/export\s+default\s+(?:async\s+)?(?:function\s+|class\s+)?([A-Za-z_$][\w$]*)/);
    parsed.push({ file, fileRel, fileId, text, lines, symbols, imports, defaultExport: defaultMatch ? defaultMatch[1] : null });
  }

  // Local name -> symbol id resolution (imports first, then same-file symbols).
  function resolveName(p, localName) {
    for (const imp of p.imports) {
      const hit = imp.names.find((n) => n.local === localName);
      if (hit && imp.targetFile) {
        const targetParsed = parsed.find((q) => q.fileRel === imp.targetFile);
        if (targetParsed) {
          const sym = hit.orig === 'default'
            ? targetParsed.symbols.find((s) => s.name === targetParsed.defaultExport)
            : targetParsed.symbols.find((s) => s.name === hit.orig);
          if (sym) return sym.id;
        }
        return `file:${imp.targetFile}`;
      }
    }
    const own = p.symbols.find((s) => s.name === localName);
    if (own) return own.id;
    const global = symbolByName.get(localName);
    if (global && global.length === 1) return global[0];
    return null;
  }

  // Pass 2: calls, JSX usage, Firestore paths, env vars — attributed to the
  // enclosing top-level symbol when possible, otherwise to the file.
  for (const p of parsed) {
    const ownerAt = (line) => {
      const sym = p.symbols.find((s) => line >= s.line && line <= s.endLine);
      return sym ? sym.id : p.fileId;
    };
    p.lines.forEach((lineText, i) => {
      const line = i + 1;
      const owner = ownerAt(line);

      for (const m of lineText.matchAll(/(?<![\w$.])<([A-Z][\w$]*)(?=[\s>/])/g)) {
        const target = resolveName(p, m[1]);
        if (target) addEdge(owner, target, 'renders', p.fileRel, line);
      }
      for (const m of lineText.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(/g)) {
        const name = m[1];
        if (['if', 'for', 'while', 'switch', 'catch', 'return', 'function'].includes(name)) continue;
        const target = resolveName(p, name);
        if (target && target !== owner) addEdge(owner, target, 'calls', p.fileRel, line);
      }
      for (const m of lineText.matchAll(/\b(?:collection|doc)\(\s*db\s*,\s*([^)]*)\)/g)) {
        const segments = m[1].split(',').map((s) => {
          const t = s.trim();
          const lit = t.match(/^['"]([^'"]+)['"]$/);
          if (lit) return lit[1];
          if (t === 'appId') return '{appId}';
          return `{${t.split('.')[0]}}`;
        }).filter(Boolean);
        if (!segments.length) continue;
        const firestorePath = segments.join('/');
        const id = `firestore:${firestorePath}`;
        addNode(id, { label: firestorePath, kind: 'firestore-path' });
        addEdge(owner, id, 'accesses-firestore', p.fileRel, line);
      }
      if (!/^\s*import\b/.test(lineText)) {
        for (const [name, ids] of symbolByName) {
          if (name.length < 3 || !/^[A-Z]/.test(name)) continue;
          if (!new RegExp(`(?<![\\w$.])${name}(?![\\w$])`).test(lineText)) continue;
          const target = resolveName(p, name);
          if (!target || target === owner) continue;
          const targetNode = nodes.get(target);
          if (targetNode && targetNode.file === p.fileRel && targetNode.line === line) continue;
          if (targetNode && ['interface', 'type', 'class'].includes(targetNode.kind)) {
            addEdge(owner, target, 'references-type', p.fileRel, line);
          }
        }
      }
      for (const m of lineText.matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
        const id = `env:${m[1]}`;
        addNode(id, { label: m[1], kind: 'env-var' });
        addEdge(owner, id, 'reads-env', p.fileRel, line);
      }
    });
  }

  const nodeList = [...nodes.values()];
  const edgeList = [...edges.values()];
  const degree = new Map();
  for (const e of edgeList) {
    degree.set(e.source, (degree.get(e.source) || 0) + e.count);
    degree.set(e.target, (degree.get(e.target) || 0) + e.count);
  }
  for (const n of nodeList) n.degree = degree.get(n.id) || 0;

  return {
    generatedAt: new Date().toISOString(),
    generator: 'scripts/build-code-graph.mjs (dependency-free code graph)',
    note: 'Index only. Verify exact source lines before editing. Query with: node scripts/build-code-graph.mjs def|callers|query|affected <name>',
    stats: {
      files: fileStats.length,
      sourceBytes: fileStats.reduce((a, f) => a + f.bytes, 0),
      sourceLines: fileStats.reduce((a, f) => a + f.lines, 0),
      nodes: nodeList.length,
      edges: edgeList.length,
    },
    fileStats,
    nodes: nodeList,
    edges: edgeList,
  };
}

function loadGraph() {
  if (fs.existsSync(graphPath)) return JSON.parse(fs.readFileSync(graphPath, 'utf8'));
  return buildGraph();
}

function findNodes(graph, term) {
  const t = term.toLowerCase();
  const exact = graph.nodes.filter((n) => n.label.toLowerCase() === t);
  if (exact.length) return exact;
  return graph.nodes.filter((n) => n.label.toLowerCase().includes(t) || n.id.toLowerCase().includes(t));
}

function describe(graph, node) {
  const where = node.file ? ` (${node.file}${node.line ? `:${node.line}` : ''})` : '';
  return `${node.label} [${node.kind}]${where}`;
}

function printNeighbors(graph, node, direction) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const rel = graph.edges.filter((e) => (direction === 'in' ? e.target === node.id : e.source === node.id));
  if (!rel.length) {
    console.log(direction === 'in' ? '  (no incoming edges)' : '  (no outgoing edges)');
    return;
  }
  for (const e of rel.sort((a, b) => b.count - a.count)) {
    const other = byId.get(direction === 'in' ? e.source : e.target);
    console.log(`  ${e.relation} x${e.count} ${direction === 'in' ? '<-' : '->'} ${other ? describe(graph, other) : e.source} @ ${e.locations.join(', ')}`);
  }
}

function query(command, term) {
  const graph = loadGraph();
  const matches = findNodes(graph, term);
  if (!matches.length) {
    console.log(`No node matching "${term}". Try: node scripts/build-code-graph.mjs query <keyword>`);
    process.exitCode = 4;
    return;
  }
  const shown = matches.slice(0, 8);
  for (const node of shown) {
    console.log(describe(graph, node));
    if (command === 'def') {
      printNeighbors(graph, node, 'in');
    } else if (command === 'callers' || command === 'affected') {
      console.log(' incoming (callers / dependents):');
      printNeighbors(graph, node, 'in');
      if (command === 'affected') {
        console.log(' outgoing (dependencies):');
        printNeighbors(graph, node, 'out');
      }
    } else {
      console.log(' outgoing:');
      printNeighbors(graph, node, 'out');
      console.log(' incoming:');
      printNeighbors(graph, node, 'in');
    }
  }
  if (matches.length > shown.length) console.log(`...and ${matches.length - shown.length} more matches; narrow the term.`);
}

function writeOutputs(graph) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(graphPath, JSON.stringify(graph, null, 2) + '\n');

  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const hubs = [...graph.nodes].sort((a, b) => b.degree - a.degree).slice(0, 20);
  const firestore = graph.nodes.filter((n) => n.kind === 'firestore-path');
  const envVars = graph.nodes.filter((n) => n.kind === 'env-var');
  const approxTokens = (bytes) => Math.round(bytes / 3.5);
  const report = [
    '# tool-application-farm code graph',
    '',
    `Generated: ${graph.generatedAt} by \`npm run graph:code\` (scripts/build-code-graph.mjs).`,
    '',
    '## Why this exists',
    '',
    'Query this graph before reading whole source files. It answers "where is X defined,',
    'who calls/renders X, what does X touch" in a few hundred tokens instead of loading',
    'large files (MainApp.tsx alone is ~73 KB) into context. The graph is an index,',
    'not the source of truth: verify exact lines before editing, and regenerate after',
    'code changes with `npm run graph:code`.',
    '',
    '## Query commands (preferred over reading graph.json whole)',
    '',
    '```bash',
    'node scripts/build-code-graph.mjs def MainApp        # definition + who references it',
    'node scripts/build-code-graph.mjs callers ToolRenderer',
    'node scripts/build-code-graph.mjs query login        # fuzzy node search + neighbors',
    'node scripts/build-code-graph.mjs affected User      # dependents + dependencies',
    '```',
    '',
    '## Stats',
    '',
    `- Source files: ${graph.stats.files}, lines: ${graph.stats.sourceLines}, bytes: ${graph.stats.sourceBytes} (~${approxTokens(graph.stats.sourceBytes)} tokens if read whole)`,
    `- Graph: ${graph.stats.nodes} nodes, ${graph.stats.edges} edges`,
    '- A single def/callers query typically returns < 500 tokens.',
    '',
    '## Files',
    '',
    '| File | Lines | Bytes | Top-level symbols |',
    '| --- | ---: | ---: | --- |',
    ...graph.fileStats.map((f) => `| ${f.file} | ${f.lines} | ${f.bytes} | ${f.symbols.join(', ') || '-'} |`),
    '',
    '## Hub nodes (highest degree — change with care)',
    '',
    ...hubs.map((n) => `- ${describe(graph, n)} — degree ${n.degree}`),
    '',
    '## Firestore paths accessed',
    '',
    ...(firestore.length
      ? firestore.map((n) => {
          const users = graph.edges.filter((e) => e.target === n.id)
            .map((e) => `${byId.get(e.source)?.label || e.source} @ ${e.locations.join(', ')}`);
          return `- \`${n.label}\` — ${users.join('; ')}`;
        })
      : ['- (none detected)']),
    '',
    '## Environment variables read (names only)',
    '',
    ...(envVars.length ? envVars.map((n) => `- ${n.label}`) : ['- (none detected)']),
    '',
    '## Import graph (internal)',
    '',
    ...graph.edges
      .filter((e) => e.relation === 'imports' && e.target.startsWith('file:'))
      .map((e) => `- ${byId.get(e.source)?.label} -> ${byId.get(e.target)?.label}`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'GRAPH_REPORT.md'), report);

  const embedded = JSON.stringify({ nodes: graph.nodes, edges: graph.edges }).replace(/<\/script>/g, '<\\/script>');
  const html = `<!doctype html>
<html lang="zh-Hant"><head><meta charset="utf-8"><title>tool-application-farm code graph</title>
<style>body{font-family:system-ui,sans-serif;margin:0;display:flex;height:100vh}#side{width:340px;padding:16px;overflow:auto;border-right:1px solid #ddd}svg{flex:1;background:#fafafa}input{width:100%;padding:8px;box-sizing:border-box}.node{cursor:pointer}text{font-size:11px;pointer-events:none}</style>
</head><body>
<div id="side"><h2>Code graph</h2><p>${graph.stats.nodes} nodes / ${graph.stats.edges} edges<br>Generated ${graph.generatedAt}</p>
<input id="q" placeholder="Search node..."><div id="info"><p>Click a node for details.</p></div></div>
<svg id="g"></svg>
<script>
const graph=${embedded};
const svg=document.getElementById('g'),info=document.getElementById('info');
const W=1100,H=800,cx=W/2,cy=H/2,R=Math.min(W,H)/2-90;
svg.setAttribute('viewBox','0 0 '+W+' '+H);
const pos=new Map();
graph.nodes.forEach((n,i)=>{const a=2*Math.PI*i/graph.nodes.length;pos.set(n.id,[cx+R*Math.cos(a),cy+R*Math.sin(a)]);});
const NS='http://www.w3.org/2000/svg';
for(const e of graph.edges){const[a,b]=[pos.get(e.source),pos.get(e.target)];if(!a||!b)continue;
const l=document.createElementNS(NS,'line');l.setAttribute('x1',a[0]);l.setAttribute('y1',a[1]);l.setAttribute('x2',b[0]);l.setAttribute('y2',b[1]);l.setAttribute('stroke','#ccc');svg.appendChild(l);}
const byId=new Map(graph.nodes.map(n=>[n.id,n]));
function show(n){const rel=graph.edges.filter(e=>e.source===n.id||e.target===n.id);
info.innerHTML='<h3>'+n.label+'</h3><p>'+n.kind+(n.file?'<br>'+n.file+(n.line?':'+n.line:''):'')+'</p><ul>'+
rel.map(e=>'<li>'+e.relation+' x'+e.count+': '+(e.source===n.id?'→ '+(byId.get(e.target)?.label||e.target):'← '+(byId.get(e.source)?.label||e.source))+'<br><small>'+e.locations.join(', ')+'</small></li>').join('')+'</ul>';}
const circles=new Map();
for(const n of graph.nodes){const[x,y]=pos.get(n.id);
const c=document.createElementNS(NS,'circle');c.setAttribute('cx',x);c.setAttribute('cy',y);
c.setAttribute('r',Math.max(4,Math.min(14,3+n.degree)));c.setAttribute('fill',n.kind==='file'?'#2563eb':n.kind==='firestore-path'?'#dc2626':'#16a34a');
c.classList.add('node');c.addEventListener('click',()=>show(n));svg.appendChild(c);circles.set(n.id,c);
const t=document.createElementNS(NS,'text');t.setAttribute('x',x+8);t.setAttribute('y',y+3);t.textContent=n.label;svg.appendChild(t);}
document.getElementById('q').addEventListener('input',e=>{const q=e.target.value.toLowerCase();
for(const n of graph.nodes)circles.get(n.id).setAttribute('opacity',!q||n.label.toLowerCase().includes(q)?1:0.15);});
</script></body></html>
`;
  fs.writeFileSync(path.join(outDir, 'graph.html'), html);
  return report;
}

const [command, term] = process.argv.slice(2);
if (command && ['def', 'callers', 'query', 'affected'].includes(command)) {
  if (!term) {
    console.error(`Usage: node scripts/build-code-graph.mjs ${command} <name>`);
    process.exit(2);
  }
  query(command, term);
} else if (!command || command === 'build') {
  const graph = buildGraph();
  writeOutputs(graph);
  console.log(`Code graph built: ${graph.stats.nodes} nodes, ${graph.stats.edges} edges, ${graph.stats.files} files (${graph.stats.sourceBytes} source bytes).`);
  console.log('Outputs: docs/code-graph/graph.json, docs/code-graph/GRAPH_REPORT.md, docs/code-graph/graph.html');
} else {
  console.error('Usage: node scripts/build-code-graph.mjs [build|def|callers|query|affected] [name]');
  process.exit(2);
}
