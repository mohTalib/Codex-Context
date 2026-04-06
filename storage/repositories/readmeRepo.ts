import { DatabaseSync } from "node:sqlite";
import { DirectoryReadme } from "shared/types";

export class ReadmeRepo {
  constructor(private db: DatabaseSync) {
    this.db.exec(`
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
    `);
  }

  upsert(readme: DirectoryReadme): void {
    this.db.prepare(`
      INSERT INTO directory_readmes
        (id,dir_path,relative_path,content,files_included,token_count,generated_at,version)
      VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        content=excluded.content, files_included=excluded.files_included,
        token_count=excluded.token_count, generated_at=excluded.generated_at,
        version=excluded.version
    `).run(
      readme.id, readme.dirPath, readme.relativePath, readme.content,
      JSON.stringify(readme.filesIncluded), readme.tokenCount,
      readme.generatedAt, readme.version
    );
  }

  getByDir(dirPath: string): DirectoryReadme | null {
    const row = this.db.prepare(
      "SELECT * FROM directory_readmes WHERE dir_path=?"
    ).get(dirPath) as any;
    return row ? this.toReadme(row) : null;
  }

  getAll(): DirectoryReadme[] {
    return (this.db.prepare(
      "SELECT * FROM directory_readmes ORDER BY relative_path"
    ).all() as any[]).map(this.toReadme);
  }

  search(query: string, limit = 6): DirectoryReadme[] {
    const q = `%${query.toLowerCase()}%`;
    return (this.db.prepare(`
      SELECT * FROM directory_readmes
      WHERE lower(content) LIKE ? OR lower(relative_path) LIKE ?
      ORDER BY version DESC LIMIT ?
    `).all(q, q, limit) as any[]).map(this.toReadme);
  }

  getTotalTokenCount(): number {
    const row = this.db.prepare(
      "SELECT SUM(token_count) as total FROM directory_readmes"
    ).get() as any;
    return row?.total ?? 0;
  }

  getCount(): number {
    const row = this.db.prepare(
      "SELECT COUNT(*) as cnt FROM directory_readmes"
    ).get() as any;
    return row?.cnt ?? 0;
  }

  deleteByDir(dirPath: string): void {
    this.db.prepare("DELETE FROM directory_readmes WHERE dir_path=?").run(dirPath);
  }

  deleteAll(): void {
    this.db.prepare("DELETE FROM directory_readmes").run();
  }

  private toReadme(row: any): DirectoryReadme {
    return {
      id: row.id, dirPath: row.dir_path, relativePath: row.relative_path,
      content: row.content, filesIncluded: JSON.parse(row.files_included),
      tokenCount: row.token_count, generatedAt: row.generated_at, version: row.version,
    };
  }
}
