import { DatabaseSync } from "node:sqlite";
import { CodeChunk } from "shared/types";

export class EmbeddingRepo {
  constructor(private db: DatabaseSync) {}

  upsertChunk(chunk: CodeChunk): void {
    this.db.prepare(`
      INSERT INTO code_chunks (id,file_path,content,start_line,end_line,chunk_type,name)
      VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        content=excluded.content, start_line=excluded.start_line, end_line=excluded.end_line
    `).run(
      chunk.id, chunk.filePath, chunk.content,
      chunk.startLine, chunk.endLine, chunk.chunkType, chunk.name ?? null
    );
  }

  getChunksByFile(filePath: string): CodeChunk[] {
    return (this.db.prepare("SELECT * FROM code_chunks WHERE file_path=?").all(filePath) as any[])
      .map(this.toChunk);
  }

  deleteChunksByFile(filePath: string): void {
    this.db.prepare("DELETE FROM code_chunks WHERE file_path=?").run(filePath);
  }

  // Kept for compatibility — BM25 replaces vectors, so no embeddings table
  upsertEmbeddings(_records: any[]): void {}
  deleteEmbeddingsByFile(_filePath: string): void {}
  hasEmbeddingsForFile(_filePath: string): boolean { return false; }
  getTotalEmbeddingCount(): number {
    const row = this.db.prepare("SELECT COUNT(*) as cnt FROM code_chunks").get() as any;
    return row?.cnt ?? 0;
  }

  private toChunk(row: any): CodeChunk {
    return {
      id: row.id, filePath: row.file_path, content: row.content,
      startLine: row.start_line, endLine: row.end_line,
      chunkType: row.chunk_type, name: row.name,
    };
  }
}
