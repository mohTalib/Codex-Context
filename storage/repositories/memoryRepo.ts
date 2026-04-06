import { DatabaseSync } from "node:sqlite";
import { MemoryEntry, Decision } from "shared/types";

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export class MemoryRepo {
  constructor(private db: DatabaseSync) {}

  // ─── Memory entries ───────────────────────────────────────────

  addMemoryEntry(entry: Omit<MemoryEntry, "id" | "timestamp">): MemoryEntry {
    const id = uid();
    const timestamp = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO memory_entries (id,type,prompt,summary,files_affected,tags,created_at)
      VALUES (?,?,?,?,?,?,?)
    `).run(
      id, entry.type, entry.prompt, entry.summary,
      JSON.stringify(entry.filesAffected),
      JSON.stringify(entry.tags), timestamp
    );
    return { ...entry, id, timestamp };
  }

  getRecentMemory(limit = 20): MemoryEntry[] {
    return (this.db.prepare(
      "SELECT * FROM memory_entries ORDER BY created_at DESC LIMIT ?"
    ).all(limit) as any[]).map(this.toMemory);
  }

  searchMemory(keyword: string, limit = 10): MemoryEntry[] {
    const q = `%${keyword.toLowerCase()}%`;
    return (this.db.prepare(`
      SELECT * FROM memory_entries
      WHERE lower(summary) LIKE ? OR lower(prompt) LIKE ? OR lower(tags) LIKE ?
      ORDER BY created_at DESC LIMIT ?
    `).all(q, q, q, limit) as any[]).map(this.toMemory);
  }

  // ─── Decisions ────────────────────────────────────────────────

  addDecision(d: Omit<Decision, "id" | "timestamp">): Decision {
    const id = uid();
    const timestamp = new Date().toISOString();
    this.db.prepare(`
      INSERT INTO decisions (id,description,rationale,files_changed,created_at)
      VALUES (?,?,?,?,?)
    `).run(id, d.description, d.rationale, JSON.stringify(d.filesChanged), timestamp);
    return { ...d, id, timestamp };
  }

  getRecentDecisions(limit = 10): Decision[] {
    return (this.db.prepare(
      "SELECT * FROM decisions ORDER BY created_at DESC LIMIT ?"
    ).all(limit) as any[]).map(this.toDecision);
  }

  deleteDecision(id: string): void {
    this.db.prepare("DELETE FROM decisions WHERE id=?").run(id);
  }

  // ─── Project meta ─────────────────────────────────────────────

  setMeta(key: string, value: string): void {
    this.db.prepare(`
      INSERT INTO project_meta (key,value,updated_at)
      VALUES (?,?,datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
    `).run(key, value);
  }

  getMeta(key: string): string | null {
    const row = this.db.prepare("SELECT value FROM project_meta WHERE key=?").get(key) as any;
    return row?.value ?? null;
  }

  private toMemory(row: any): MemoryEntry {
    return {
      id: row.id, type: row.type, prompt: row.prompt, summary: row.summary,
      filesAffected: JSON.parse(row.files_affected),
      tags: JSON.parse(row.tags), timestamp: row.created_at,
    };
  }

  private toDecision(row: any): Decision {
    return {
      id: row.id, description: row.description, rationale: row.rationale,
      filesChanged: JSON.parse(row.files_changed), timestamp: row.created_at,
    };
  }
}
