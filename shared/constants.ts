export const EXTENSION_ID = "projectbrain-ai";
export const EXTENSION_NAME = "ProjectBrain AI";

// ─── AI README files ─────────────────────────────────────────────
/** Filename written into every scanned directory */
export const AI_README_FILENAME = ".ai-context.md";
/** Header stamp so we know we wrote it */
export const AI_README_HEADER = "<!-- projectbrain:auto-generated -->";
/** Max source-code chars fed to Claude per directory README prompt */
export const MAX_DIR_CONTENT_FOR_GENERATION = 18_000;
/** Directories with fewer files than this get merged upward */
export const MIN_FILES_FOR_OWN_README = 1;

// ─── Claude API ───────────────────────────────────────────────────
export const CLAUDE_MODEL = "claude-sonnet-4-20250514";
export const CLAUDE_MAX_TOKENS = 1500;
export const CLAUDE_CONTEXT_MAX_TOKENS = 2048;

// ─── File scanning ───────────────────────────────────────────────
export const SUPPORTED_EXTENSIONS = [
  "ts", "tsx", "js", "jsx", "mjs", "cjs",
  "py", "go", "java", "cs", "cpp", "c", "h",
  "rb", "rs", "php", "swift", "kt", "scala",
  "vue", "svelte"
];

export const IGNORED_DIRS = [
  "node_modules", ".git", "dist", "build", "out",
  ".next", ".nuxt", "coverage", ".turbo", "__pycache__",
  "venv", ".venv", "vendor", "target", ".cache",
  "storybook-static", ".parcel-cache"
];

export const MAX_FILE_SIZE_BYTES = 500_000;

// ─── Chunker ─────────────────────────────────────────────────────
export const MAX_CHUNK_TOKENS   = 400;
export const CHUNK_OVERLAP_LINES = 5;

// ─── BM25 search ─────────────────────────────────────────────────
export const TOP_K_RESULTS = 8;
export const BM25_K1 = 1.5;
export const BM25_B  = 0.75;

// ─── Context builder ─────────────────────────────────────────────
export const MAX_CONTEXT_TOKENS = 6000;
export const MAX_GRAPH_NODES_IN_CONTEXT = 30;
export const MAX_DECISIONS_IN_CONTEXT = 5;

// ─── DB ──────────────────────────────────────────────────────────
export const DB_FILENAME = "projectbrain.sqlite";

// ─── Commands ────────────────────────────────────────────────────
export const COMMANDS = {
  ANALYZE:          `${EXTENSION_ID}.analyzeProject`,
  ENHANCE_PROMPT:   `${EXTENSION_ID}.enhancePrompt`,
  SHOW_MEMORY:      `${EXTENSION_ID}.showMemory`,
  CLEAR_MEMORY:     `${EXTENSION_ID}.clearMemory`,
  RECORD_DECISION:  `${EXTENSION_ID}.recordDecision`,
  SHOW_GRAPH:       `${EXTENSION_ID}.showGraph`,
  REGEN_READMES:    `${EXTENSION_ID}.regenerateReadmes`,
  VIEW_DIR_README:  `${EXTENSION_ID}.viewDirReadme`,
} as const;

// ─── Views ───────────────────────────────────────────────────────
export const VIEWS = {
  MEMORY_TREE: `${EXTENSION_ID}.memoryView`,
  GRAPH_PANEL: `${EXTENSION_ID}.graphPanel`,
} as const;

// ─── Config keys ─────────────────────────────────────────────────
export const CONFIG = {
  CLAUDE_API_KEY:     `${EXTENSION_ID}.claudeApiKey`,
  AUTO_ANALYZE:       `${EXTENSION_ID}.autoAnalyzeOnOpen`,
  AUTO_REINDEX:       `${EXTENSION_ID}.autoReindexOnSave`,
  MAX_CONTEXT_TOKENS: `${EXTENSION_ID}.maxContextTokens`,
  README_LANGUAGE:    `${EXTENSION_ID}.readmeLanguage`,
} as const;
