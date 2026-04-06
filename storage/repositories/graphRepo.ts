import { DatabaseSync } from "node:sqlite";
import { GraphNode, GraphEdge, ProjectGraph } from "shared/types";

export class GraphRepo {
  constructor(private db: DatabaseSync) {}

  // ─── Nodes ────────────────────────────────────────────────────

  upsertNode(node: GraphNode): void {
    this.db.prepare(`
      INSERT INTO graph_nodes (id,type,name,path,start_line,end_line,signature,doc_comment)
      VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name, start_line=excluded.start_line,
        end_line=excluded.end_line, signature=excluded.signature,
        doc_comment=excluded.doc_comment
    `).run(
      node.id, node.type, node.name, node.path,
      node.startLine ?? null, node.endLine ?? null,
      node.signature ?? null, node.docComment ?? null
    );
  }

  upsertNodes(nodes: GraphNode[]): void {
    const stmt = this.db.prepare(`
      INSERT INTO graph_nodes (id,type,name,path,start_line,end_line,signature,doc_comment)
      VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name, start_line=excluded.start_line,
        end_line=excluded.end_line, signature=excluded.signature,
        doc_comment=excluded.doc_comment
    `);
    for (const n of nodes) {
      stmt.run(
        n.id, n.type, n.name, n.path,
        n.startLine ?? null, n.endLine ?? null,
        n.signature ?? null, n.docComment ?? null
      );
    }
  }

  getNode(id: string): GraphNode | null {
    const row = this.db.prepare("SELECT * FROM graph_nodes WHERE id=?").get(id) as any;
    return row ? this.toNode(row) : null;
  }

  getAllNodes(): GraphNode[] {
    return (this.db.prepare("SELECT * FROM graph_nodes").all() as any[]).map(this.toNode);
  }

  getNodesByFile(filePath: string): GraphNode[] {
    return (this.db.prepare("SELECT * FROM graph_nodes WHERE path=?").all(filePath) as any[])
      .map(this.toNode);
  }

  deleteNodesByFile(filePath: string): void {
    this.db.prepare("DELETE FROM graph_nodes WHERE path=?").run(filePath);
  }

  // ─── Edges ────────────────────────────────────────────────────

  upsertEdge(edge: GraphEdge): void {
    const id = `${edge.from}__${edge.to}__${edge.type}`;
    this.db.prepare(`
      INSERT OR REPLACE INTO graph_edges (id,from_id,to_id,type,weight)
      VALUES (?,?,?,?,?)
    `).run(id, edge.from, edge.to, edge.type, edge.weight ?? 1.0);
  }

  upsertEdges(edges: GraphEdge[]): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO graph_edges (id,from_id,to_id,type,weight)
      VALUES (?,?,?,?,?)
    `);
    for (const e of edges) {
      stmt.run(`${e.from}__${e.to}__${e.type}`, e.from, e.to, e.type, e.weight ?? 1.0);
    }
  }

  getAllEdges(): GraphEdge[] {
    return (this.db.prepare("SELECT * FROM graph_edges").all() as any[]).map(this.toEdge);
  }

  getEdgesFrom(nodeId: string): GraphEdge[] {
    return (this.db.prepare("SELECT * FROM graph_edges WHERE from_id=?").all(nodeId) as any[])
      .map(this.toEdge);
  }

  getFullGraph(): ProjectGraph {
    return {
      nodes: this.getAllNodes(),
      edges: this.getAllEdges(),
      builtAt: new Date().toISOString(),
    };
  }

  getRelevantNodes(query: string, limit = 10): GraphNode[] {
    const words = query.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    const all = this.getAllNodes();
    const scored = all.map(n => {
      let score = 0;
      const name = n.name.toLowerCase();
      const shortPath = n.path.toLowerCase().split(/[/\\]/).pop() || "";
      for (const w of words) {
        if (name.includes(w)) score += 3;
        if (shortPath.includes(w)) score += 2;
        if (n.signature?.toLowerCase().includes(w)) score += 1;
      }
      return { n, score };
    });
    return scored.filter(s => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(s => s.n);
  }

  private toNode(row: any): GraphNode {
    return {
      id: row.id, type: row.type, name: row.name, path: row.path,
      startLine: row.start_line, endLine: row.end_line,
      signature: row.signature, docComment: row.doc_comment,
    };
  }

  private toEdge(row: any): GraphEdge {
    return { from: row.from_id, to: row.to_id, type: row.type, weight: row.weight };
  }
}
