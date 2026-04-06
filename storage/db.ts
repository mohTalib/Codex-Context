import { DatabaseSync } from "node:sqlite";
import * as fs from "fs";
import * as path from "path";
import { DB_FILENAME } from "../shared/constants";

let _db: DatabaseSync | null = null;

export function getDb(storagePath: string): DatabaseSync {
  if (_db) return _db;

  const dbPath = path.join(storagePath, DB_FILENAME);
  _db = new DatabaseSync(dbPath);

  _db.exec("PRAGMA journal_mode = WAL");
  _db.exec("PRAGMA foreign_keys = ON");
  _db.exec("PRAGMA synchronous = NORMAL");

  // Run schema inline (no file read needed)
  _db.exec(SCHEMA);

  return _db;
}

export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

export function resetDb(storagePath: string): void {
  const db = getDb(storagePath);
  db.exec(`
    DELETE FROM directory_readmes;
    DELETE FROM code_chunks;
    DELETE FROM graph_edges;
    DELETE FROM graph_nodes;
    DELETE FROM memory_entries;
    DELETE FROM decisions;
    DELETE FROM project_meta;
  `);
}

// ─── Schema embedded directly (no file read on Windows) ──────────
const SCHEMA = `
CREATE TABLE IF NOT EXISTS graph_nodes (
  id          TEXT PRIMARY KEY,
  type        TEXT NOT NULL,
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
  type      TEXT NOT NULL,
  weight    REAL DEFAULT 1.0
);
CREATE INDEX IF NOT EXISTS idx_edges_from ON graph_edges(from_id);
CREATE INDEX IF NOT EXISTS idx_edges_to   ON graph_edges(to_id);

CREATE TABLE IF NOT EXISTS code_chunks (
  id          TEXT PRIMARY KEY,
  file_path   TEXT NOT NULL,
  content     TEXT NOT NULL,
  start_line  INTEGER NOT NULL,
  end_line    INTEGER NOT NULL,
  chunk_type  TEXT NOT NULL,
  name        TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chunks_file ON code_chunks(file_path);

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
CREATE INDEX IF NOT EXISTS idx_readme_dir ON directory_readmes(dir_path);

CREATE TABLE IF NOT EXISTS memory_entries (
  id             TEXT PRIMARY KEY,
  type           TEXT NOT NULL,
  prompt         TEXT NOT NULL,
  summary        TEXT NOT NULL,
  files_affected TEXT NOT NULL DEFAULT '[]',
  tags           TEXT NOT NULL DEFAULT '[]',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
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

CREATE TABLE IF NOT EXISTS project_meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;
