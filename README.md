# CodexContext

**Structural memory for AI coding assistants.**  
Auto-generates `.ai-context.md` documentation per directory using Claude, then keeps them synchronized with every file save. Gives Cursor, Copilot, Claude, and any AI tool permanent knowledge of your codebase — without re-reading source files from scratch every time.

---

## The Problem

Every time you ask an AI coding assistant a question, it starts from zero. It has no memory of your architecture, no understanding of which modules own which logic, and no awareness of decisions made last week. On any codebase larger than ~20 files it starts hallucinating missing context.

## The Solution

CodexContext writes compressed, structured documentation into every directory of your project:

```
your-project/
├── src/
│   ├── auth/
│   │   ├── auth.ts
│   │   ├── oauth.ts
│   │   └── .ai-context.md     ← AI reads this instead of all source files
│   ├── db/
│   │   ├── userRepo.ts
│   │   └── .ai-context.md
│   └── api/
│       └── .ai-context.md
└── .ai-context.md              ← Root: full project overview
```

Each `.ai-context.md` is ~300–500 words covering purpose, key exports, internal logic, and dependencies. An AI reading these files understands your entire codebase in a fraction of the tokens.

---

## Requirements

| Requirement | Minimum |
|-------------|---------|
| Node.js | v22+ |
| VS Code / Cursor | 1.85+ |
| Anthropic API key | Free tier sufficient |

> **No C++ compiler needed.** Uses Node's built-in `node:sqlite` — zero native dependencies.

---

## Installation

### Step 1 — Build from source

**Windows** — open Command Prompt in the project folder:

```cmd
npm install
npm run build
npm install -g @vscode/vsce
vsce package --no-dependencies
```

Or just double-click **`build.cmd`**.

**macOS / Linux:**

```bash
npm install && npm run build
npm install -g @vscode/vsce
vsce package --no-dependencies
```

This produces `codexcontext-2.0.0.vsix` in the project folder.

### Step 2 — Install in Cursor / VS Code

```
Ctrl+Shift+P  →  Extensions: Install from VSIX
```

Select the `.vsix` file → Install → Reload Window.

### Step 3 — Add your Anthropic API key

```
Ctrl+,  →  search "CodexContext"  →  paste sk-ant-api03-...
```

Get a key at [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys).

---

## Usage

### First run

```
Ctrl+Shift+P  →  CodexContext: Analyze Project
```

Three phases run automatically:

| Phase | What happens |
|-------|-------------|
| 🕸 Graph | Parses every source file. Extracts functions, classes, interfaces, imports. Builds a relationship graph in SQLite. |
| 📝 READMEs | Sends each directory's source to Claude. Receives a structured `.ai-context.md`. Writes it to disk. |
| 🔎 Indexing | Builds a BM25 full-text search index over source files and README files combined. |

### Auto-update on save

After the first run, CodexContext watches for file changes. When you save a source file:

1. File watcher fires (3 second debounce)
2. Graph for that file is re-extracted
3. Claude rewrites the directory's `.ai-context.md`
4. BM25 index is invalidated and rebuilt on next search

Status bar shows: `updated .ai-context.md for auth/`

### Enhance prompt for external AI tools

```
Ctrl+Shift+P  →  CodexContext: Enhance AI Prompt
```

Type your question. CodexContext assembles relevant `.ai-context.md` files, graph symbols, code snippets, and past decisions — then copies the enriched context to clipboard for use in Claude.ai, ChatGPT, or Gemini.

### Works in Cursor automatically

Because `.ai-context.md` files are real files on disk, **Cursor's `@codebase` and `Ctrl+K` read them automatically** with no extra steps.

### Record decisions

```
Ctrl+Shift+P  →  CodexContext: Record Decision
```

Stores architectural choices in SQLite. Injected into future enhanced prompts automatically.

---

## Full Architecture

```
┌─────────────────────────────────────────────────────┐
│                  VS Code / Cursor                    │
│                                                      │
│  ┌──────────────┐    ┌──────────────────────────┐   │
│  │  File Watcher│    │     Command Palette       │   │
│  │  (save event)│    │  Analyze / Enhance / etc  │   │
│  └──────┬───────┘    └────────────┬─────────────┘   │
└─────────┼──────────────────────────┼────────────────┘
          │                          │
          ▼                          ▼
┌─────────────────────────────────────────────────────┐
│                   MemoryManager                      │
│                                                      │
│  ┌─────────────┐ ┌───────────────┐ ┌─────────────┐ │
│  │GraphBuilder │ │ReadmeGenerator│ │ContextBuilder│ │
│  │             │ │               │ │              │ │
│  │Parse source │ │Call Claude    │ │BM25 search + │ │
│  │into nodes + │ │per directory  │ │README +      │ │
│  │edges        │ │Write .md file │ │graph assembly│ │
│  └──────┬──────┘ └──────┬────────┘ └─────────────┘ │
└─────────┼───────────────┼──────────────────────────┘
          │               │
          ▼               ▼
┌─────────────────────────────────────────────────────┐
│          SQLite  (node:sqlite — built into Node 22)  │
│                                                      │
│  graph_nodes   graph_edges   directory_readmes       │
│  code_chunks   memory_entries   decisions            │
│  project_meta                                        │
└───────────────────────────┬─────────────────────────┘
                            │
                            ▼
                ┌───────────────────────┐
                │   .ai-context.md      │
                │   written to disk     │
                │   inside your project │
                └───────────────────────┘
```

---

## Module Reference

### `core/graph/`

| File | Responsibility |
|------|---------------|
| `nodeExtractor.ts` | Regex-based parser for TS/JS/Python/Go. Extracts functions, classes, interfaces with line numbers and signatures. |
| `edgeBuilder.ts` | Detects import statements, function calls, exports. Resolves local paths to absolute node IDs. |
| `graphBuilder.ts` | Orchestrates both passes. Handles incremental per-file re-indexing. Scores nodes by relevance to a query string. |

### `core/ai/`

| File | Responsibility |
|------|---------------|
| `claudeClient.ts` | Wrapper over `@anthropic-ai/sdk`. Single-turn completions with retry and exponential backoff on rate limits. |
| `readmeGenerator.ts` | Groups files by directory. Builds source context (up to 18K chars). Calls Claude with a structured prompt. Writes `.ai-context.md` to disk and SQLite. |

### `core/search/`

| File | Responsibility |
|------|---------------|
| `bm25.ts` | Full BM25 ranking engine. CamelCase-aware tokenizer. Indexes source files and README files. README files get a 1.5× relevance boost. Fully offline — no API calls. |

### `core/memory/`

| File | Responsibility |
|------|---------------|
| `contextBuilder.ts` | Combines BM25 results, README search, graph node ranking, tech stack, and decisions into a single enriched prompt within the configured token budget. |
| `memoryManager.ts` | Top-level orchestrator. Coordinates graph build → README generation → chunking → re-index on save. |
| `decisionTracker.ts` | CRUD for architectural decisions. Supports markdown export. |

### `storage/`

| File | Responsibility |
|------|---------------|
| `db.ts` | Singleton `DatabaseSync` connection. Schema embedded as a string — no external file reads. WAL mode + foreign keys enabled. |
| `repositories/graphRepo.ts` | Typed upsert/query for `graph_nodes` and `graph_edges`. |
| `repositories/readmeRepo.ts` | Typed upsert/search for `directory_readmes`. |
| `repositories/memoryRepo.ts` | Memory entries, decisions, and project metadata. |
| `repositories/embeddingRepo.ts` | Code chunk storage (BM25 source corpus). |

### `extension/src/`

| File | Responsibility |
|------|---------------|
| `extension.ts` | VS Code `activate()`. Wires DB → repos → Claude → MemoryManager → commands → sidebar → watcher. |
| `commands/analyzeProject.ts` | Full index pipeline with progress bar. Validates API key before starting. |
| `commands/enhancePrompt.ts` | Input box → context build → clipboard / editor / summary output. |
| `commands/showMemory.ts` | QuickPick browser for memory, decisions, search, and stats. |
| `providers/memoryProvider.ts` | Sidebar tree view: stats, README count, decisions, memory entries. |
| `providers/graphProvider.ts` | Webview with `vis-network` interactive graph. Click nodes to open files. Filter by name. |
| `services/fileScanner.ts` | Recursive workspace walker. Parses `.gitignore`. Skips minified files and files over 500 KB. |
| `services/contextInjector.ts` | `FileSystemWatcher` with 3-second debounce. Skips `.ai-context.md` files to avoid recursive loops. |

---

## Data Flows

### Analyze Project

```
scanWorkspace()  →  string[] of absolute paths
        │
        ▼
GraphBuilder.buildGraph()
  Pass 1: extractNodes() — regex parse each file
          → upsert graph_nodes
  Pass 2: extractEdges() — detect imports/calls
          → resolve paths → upsert graph_edges
        │
        ▼
ReadmeGenerator.generateAll()
  Group files by directory
  For each dir:
    build source context (≤18K chars)
    call Claude → structured markdown
    write .ai-context.md to disk
    upsert directory_readmes
  Generate root .ai-context.md last
        │
        ▼
chunkFile() per source file
  Semantic blocks (functions/classes first)
  Sliding window for remaining lines
  upsert code_chunks
        │
        ▼
TechStackDetector.detect()
  Read package.json / go.mod / requirements.txt
  Store as JSON in project_meta
        │
        ▼
ContextBuilder.invalidateIndex()
  BM25 rebuilt on next query
```

### File Save

```
User saves auth.ts
        │  (3s debounce)
        ▼
MemoryManager.reindexFile()
  ├── GraphBuilder.reindexFile()
  │     delete old nodes + edges for auth.ts
  │     re-extract → upsert to SQLite
  ├── delete old chunks → rechunk → upsert
  └── ReadmeGenerator.regenerateForFile()
        read auth/ source files
        call Claude → new .ai-context.md
        write to disk + update SQLite

Status bar: "updated .ai-context.md for auth/"
```

### Enhance Prompt

```
User types: "Add rate limiting to login"
        │
        ▼
ContextBuilder.buildContext(prompt)
  ├── ReadmeRepo.search()     — SQL LIKE on readme content
  ├── BM25Index.search()      — offline full-text, README 1.5× boost
  ├── GraphRepo.getRelevantNodes() — name/path/signature scoring
  └── Assemble within token budget:
        ## TECH STACK
        ## CODEBASE CONTEXT    ← .ai-context.md excerpts
        ## PROJECT STRUCTURE   ← graph summary
        ## RELEVANT SYMBOLS    ← matched nodes
        ## RELEVANT CODE       ← BM25 snippets
        ## PAST DECISIONS      ← decisions table
        ## USER REQUEST

→ Copy to clipboard
```

---

## All Commands

| Command | Description |
|---------|-------------|
| `Analyze Project` | Full scan: graph + READMEs + BM25 index |
| `Enhance AI Prompt` | Build enriched context → clipboard |
| `Regenerate All .ai-context.md` | Force-refresh all README files via Claude |
| `View Directory .ai-context.md` | Open current directory's README |
| `Record Decision` | Log an architectural decision |
| `Show Memory` | Browse history, search, decisions, stats |
| `Show Code Graph` | Interactive vis-network dependency graph |
| `Clear All Memory` | Wipe SQLite DB (disk READMEs preserved) |

---

## Settings

| Setting | Default | Description |
|---------|---------|-------------|
| `codexcontext.claudeApiKey` | `""` | Anthropic API key |
| `codexcontext.autoAnalyzeOnOpen` | `false` | Auto-index on first workspace open |
| `codexcontext.autoReindexOnSave` | `true` | Update graph + README on file save |
| `codexcontext.maxContextTokens` | `6000` | Token budget for prompt assembly |
| `codexcontext.readmeLanguage` | `English` | Language for `.ai-context.md` output |

---

## Git Strategy

Commit `.ai-context.md` files — your whole team benefits from shared context.

```gitignore
# Keep READMEs in git (intentional)
# !**/.ai-context.md

# Exclude local DB only
.projectbrain/
projectbrain.sqlite
```

---

## Cost

| Action | Approx. cost |
|--------|-------------|
| Initial scan, 50-file project | ~$0.05 |
| Initial scan, 200-file project | ~$0.20 |
| File save → 1 directory README | ~$0.001 |
| Enhance prompt (BM25, offline) | $0.00 |

---

## Privacy

- Source code sent to Anthropic API **only for README generation**, one directory at a time
- Anthropic does not retain API content after processing
- Graph, BM25 index, memory, and decisions stored **locally** in VS Code global storage
- `.ai-context.md` files are plain Markdown in your project folder

---

## Supported Languages

| Language | Symbol extraction | Import detection |
|----------|------------------|-----------------|
| TypeScript / TSX | Functions, classes, interfaces | ES + dynamic imports |
| JavaScript / JSX | Functions, classes | ES + CommonJS require |
| Python | Functions, classes | import / from...import |
| Go | Functions, structs, interfaces | import blocks |
| Rust, Java, C#, Ruby, PHP, Swift, Kotlin | Generic chunking | — |

---

## Troubleshooting

**"Command not found" after install**  
→ `Ctrl+Shift+P` → `Developer: Reload Window`

**"Anthropic API key not configured"**  
→ `Ctrl+,` → search `codexcontext` → paste `sk-ant-api03-...`

**Build fails — node:sqlite errors**  
→ Requires Node.js v22+. Check with `node --version`

**READMEs not updating on save**  
→ Confirm `codexcontext.autoReindexOnSave` is `true`  
→ Check Output panel → select `CodexContext` channel for error logs

---

MIT License
