// ─── Node / Edge ────────────────────────────────────────────────
export type NodeType = "file" | "function" | "class" | "interface" | "module";
export type EdgeType = "imports" | "calls" | "defines" | "exports" | "extends" | "implements";

export interface GraphNode {
  id: string;
  type: NodeType;
  name: string;
  path: string;
  startLine?: number;
  endLine?: number;
  signature?: string;
  docComment?: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  type: EdgeType;
  weight?: number;
}

export interface ProjectGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  builtAt: string;
}

// ─── Embeddings ─────────────────────────────────────────────────
export interface CodeChunk {
  id: string;
  filePath: string;
  content: string;
  startLine: number;
  endLine: number;
  chunkType: "function" | "class" | "block" | "file";
  name?: string;
}

export interface EmbeddingRecord {
  id: string;
  chunkId: string;
  filePath: string;
  content: string;
  vector: number[];
  createdAt: string;
}

export interface SimilarityResult {
  chunk: CodeChunk;
  score: number;
  filePath: string;
}

// ─── Memory ─────────────────────────────────────────────────────
export interface MemoryEntry {
  id: string;
  type: "decision" | "context" | "error" | "refactor" | "feature";
  prompt: string;
  summary: string;
  filesAffected: string[];
  timestamp: string;
  tags: string[];
}

export interface Decision {
  id: string;
  description: string;
  rationale: string;
  filesChanged: string[];
  timestamp: string;
}

// ─── Analysis ───────────────────────────────────────────────────
export interface TechStack {
  language: string[];
  frameworks: string[];
  databases: string[];
  testingLibraries: string[];
  buildTools: string[];
  packageManager: string;
}

export interface ProjectStructure {
  rootPath: string;
  totalFiles: number;
  totalLines: number;
  directories: DirectoryInfo[];
  techStack: TechStack;
  entryPoints: string[];
}

export interface DirectoryInfo {
  path: string;
  fileCount: number;
  purpose?: string;
}

// ─── Context ─────────────────────────────────────────────────────
export interface BuiltContext {
  prompt: string;
  enhancedPrompt: string;
  relevantFiles: string[];
  graphSummary: string;
  techStack: TechStack;
  recentDecisions: Decision[];
  tokenCount: number;
}

// ─── AI README Files ─────────────────────────────────────────────
export interface DirectoryReadme {
  id: string;
  dirPath: string;
  relativePath: string;
  content: string;           // full markdown content
  filesIncluded: string[];   // files that were used to generate it
  tokenCount: number;
  generatedAt: string;
  version: number;           // increments on each update
}

export interface ReadmeGenerationResult {
  dirPath: string;
  filePath: string;          // where the .ai-context.md was written
  content: string;
  skipped: boolean;
  reason?: string;
}

export interface BM25SearchResult {
  filePath: string;
  score: number;
  excerpt: string;
  isReadme: boolean;
}

// ─── DB ──────────────────────────────────────────────────────────
export interface DBConfig {
  path: string;
}
