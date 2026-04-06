import * as fs from "fs";
import * as path from "path";
import { GraphNode, GraphEdge, ProjectGraph } from "shared/types";
import { extractNodes, fileId } from "./nodeExtractor";
import { extractEdges } from "./edgeBuilder";
import { GraphRepo } from "storage/repositories/graphRepo";
import { Logger } from "extension/src/utils/logger";

export class GraphBuilder {
  constructor(private repo: GraphRepo) {}

  /**
   * Build graph for a list of files and persist to DB.
   * Incremental: only re-processes files that have changed.
   */
  async buildGraph(
    files: string[],
    onProgress?: (current: number, total: number, file: string) => void
  ): Promise<ProjectGraph> {
    Logger.info(`GraphBuilder: starting for ${files.length} files`);

    const allNodes: GraphNode[] = [];
    const validFiles: string[] = [];

    // ─── Pass 1: extract nodes ────────────────────────────────────
    for (let i = 0; i < files.length; i++) {
      const filePath = files[i];
      onProgress?.(i + 1, files.length, filePath);

      try {
        const content = fs.readFileSync(filePath, "utf-8");
        const nodes = extractNodes(filePath, content);
        allNodes.push(...nodes);
        validFiles.push(filePath);
      } catch (err) {
        Logger.warn(`GraphBuilder: could not read ${filePath}: ${err}`);
      }
    }

    // Persist nodes
    this.repo.upsertNodes(allNodes);

    // ─── Pass 2: extract edges (needs all nodes for call resolution) ─
    const allEdges: GraphEdge[] = [];

    for (const filePath of validFiles) {
      try {
        const content = fs.readFileSync(filePath, "utf-8");
        const edges = extractEdges(filePath, content, allNodes, validFiles);
        allEdges.push(...edges);
      } catch (err) {
        Logger.warn(`GraphBuilder: edge extraction failed for ${filePath}: ${err}`);
      }
    }

    // Persist edges
    this.repo.upsertEdges(allEdges);

    Logger.info(
      `GraphBuilder: ${allNodes.length} nodes, ${allEdges.length} edges`
    );

    return {
      nodes: allNodes,
      edges: allEdges,
      builtAt: new Date().toISOString(),
    };
  }

  /** Re-index a single file (called on file-save watcher) */
  async reindexFile(
    filePath: string,
    allFilePaths: string[]
  ): Promise<void> {
    Logger.info(`GraphBuilder: reindexing ${filePath}`);

    // Remove stale nodes and edges for this file
    this.repo.deleteNodesByFile(filePath);

    try {
      const content = fs.readFileSync(filePath, "utf-8");
      const allNodes = this.repo.getAllNodes();

      const newNodes = extractNodes(filePath, content);
      this.repo.upsertNodes(newNodes);

      const updatedAllNodes = [...allNodes.filter(n => n.path !== filePath), ...newNodes];
      const newEdges = extractEdges(filePath, content, updatedAllNodes, allFilePaths);
      this.repo.upsertEdges(newEdges);
    } catch (err) {
      Logger.warn(`GraphBuilder: reindex failed for ${filePath}: ${err}`);
    }
  }

  /** Returns a human-readable summary of the graph for context injection */
  summarizeGraph(graph: ProjectGraph, maxNodes = 30): string {
    const fileNodes = graph.nodes.filter((n) => n.type === "file");
    const funcNodes = graph.nodes.filter((n) => n.type === "function");
    const classNodes = graph.nodes.filter((n) => n.type === "class");

    const lines: string[] = [
      `Files: ${fileNodes.length} | Functions: ${funcNodes.length} | Classes: ${classNodes.length}`,
      "",
    ];

    // Group functions/classes by file
    const byFile = new Map<string, GraphNode[]>();
    for (const node of graph.nodes.filter((n) => n.type !== "file")) {
      const arr = byFile.get(node.path) || [];
      arr.push(node);
      byFile.set(node.path, arr);
    }

    let count = 0;
    for (const [fp, nodes] of byFile) {
      if (count >= maxNodes) break;
      const shortPath = fp.split(/[\\/]/).slice(-3).join("/");
      const names = nodes.map((n) => `${n.type[0]}:${n.name}`).join(", ");
      lines.push(`${shortPath} → [${names}]`);
      count++;
    }

    // Import relationships
    const importEdges = graph.edges.filter((e) => e.type === "imports").slice(0, 20);
    if (importEdges.length) {
      lines.push("\nKey imports:");
      for (const e of importEdges) {
        const from = e.from.replace("file::", "").split(/[\\/]/).slice(-2).join("/");
        const to = e.to.replace("file::", "").replace("external::", "").split(/[\\/]/).slice(-2).join("/");
        lines.push(`  ${from} → ${to}`);
      }
    }

    return lines.join("\n");
  }

  /** Returns graph nodes relevant to a query (files mentioned / fuzzy name match) */
  getRelevantNodes(graph: ProjectGraph, query: string, limit = 10): GraphNode[] {
    const q = query.toLowerCase();
    const words = q.split(/\s+/).filter((w) => w.length > 3);

    const scored = graph.nodes.map((node) => {
      let score = 0;
      const name = node.name.toLowerCase();
      const shortPath = node.path.toLowerCase().split(/[\\/]/).pop() || "";

      for (const word of words) {
        if (name.includes(word)) score += 3;
        if (shortPath.includes(word)) score += 2;
        if (node.docComment?.toLowerCase().includes(word)) score += 1;
        if (node.signature?.toLowerCase().includes(word)) score += 1;
      }

      return { node, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((s) => s.node);
  }
}
