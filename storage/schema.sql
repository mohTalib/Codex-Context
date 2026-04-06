-- ProjectBrain AI – SQLite Schema v2
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ─── Graph ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS graph_nodes (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL CHECK(type IN ('file','function','class','interface','module')),
  name        TEXT NOT NULL,
  path        TEXT NOT NULL,
  start_line  INTEGER,
  end_line    INTEGER,
  signature   TEXT,
  doc_comment TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_nodes_path ON graph_nodes(path);
CREATE INDEX IF NOT EXISTS idx_nodes_type ON graph_nodes(type);

CREATE TABLE IF NOT EXISTS graph_edges (
  id        TEXT PRIMARY KEY,
  from_id   TEXT NOT NULL,
  to_id     TEXT NOT NULL,
  type      TEXT NOT NULL CHECK(type IN ('imports','calls','defines','exports','extends','implements')),
  weight    REAL DEFAULT 1.0,
  FOREIGN KEY(from_id) REFERENCES graph_nodes(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_edges_from ON graph_edges(from_id);
CREATE INDEX IF NOT EXISTS idx_edges_to   ON graph_edges(to_id);

-- ─── Code chunks (for BM25 source index) ─────────────────────────
CREATE TABLE IF NOT EXISTS code_chunks (
  id          TEXT PRIMARY KEY,
  file_path   TEXT NOT NULL,
  content     TEXT NOT NULL,
  start_line  INTEGER NOT NULL,
  end_line    INTEGER NOT NULL,
  chunk_type  TEXT NOT NULL CHECK(chunk_type IN ('function','class','block','file')),
  name        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chunks_file ON code_chunks(file_path);

-- ─── Directory READMEs (.ai-context.md) ──────────────────────────
CREATE TABLE IF NOT EXISTS directory_readmes (
  id            TEXT PRIMARY KEY,
  dir_path      TEXT NOT NULL UNIQUE,
  relative_path TEXT NOT NULL,
  content       TEXT NOT NULL,
  files_included TEXT NOT NULL DEFAULT '[]',
  token_count   INTEGER NOT NULL DEFAULT 0,
  generated_at  TEXT NOT NULL,
  version       INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_readme_dir      ON directory_readmes(dir_path);
CREATE INDEX IF NOT EXISTS idx_readme_relpath  ON directory_readmes(relative_path);

-- ─── Memory ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS memory_entries (
  id              TEXT PRIMARY KEY,
  type            TEXT NOT NULL CHECK(type IN ('decision','context','error','refactor','feature')),
  prompt          TEXT NOT NULL,
  summary         TEXT NOT NULL,
  files_affected  TEXT NOT NULL DEFAULT '[]',
  tags            TEXT NOT NULL DEFAULT '[]',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mem_type ON memory_entries(type);
CREATE INDEX IF NOT EXISTS idx_mem_date ON memory_entries(created_at);

CREATE TABLE IF NOT EXISTS decisions (
  id            TEXT PRIMARY KEY,
  description   TEXT NOT NULL,
  rationale     TEXT NOT NULL,
  files_changed TEXT NOT NULL DEFAULT '[]',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ─── Project metadata ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS project_meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
