import { GraphRepo } from "storage/repositories/graphRepo";
import { GraphNode, GraphEdge } from "shared/types";

export interface DependencyReport {
  circularDeps: string[][];
  mostImported: { path: string; count: number }[];
  mostImporting: { path: string; count: number }[];
  isolatedFiles: string[];
  totalImports: number;
}

export class DependencyAnalyzer {
  constructor(private graphRepo: GraphRepo) {}

  analyze(): DependencyReport {
    const graph = this.graphRepo.getFullGraph();
    const fileNodes = graph.nodes.filter((n) => n.type === "file");
    const importEdges = graph.edges.filter((e) => e.type === "imports");

    const inDegree = new Map<string, number>();
    const outDegree = new Map<string, number>();

    for (const node of fileNodes) {
      inDegree.set(node.id, 0);
      outDegree.set(node.id, 0);
    }

    for (const edge of importEdges) {
      outDegree.set(edge.from, (outDegree.get(edge.from) || 0) + 1);
      inDegree.set(edge.to, (inDegree.get(edge.to) || 0) + 1);
    }

    // Most imported (high in-degree)
    const nodeById = new Map(fileNodes.map((n) => [n.id, n]));
    const mostImported = [...inDegree.entries()]
      .filter(([, count]) => count > 0)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([id, count]) => ({
        path: nodeById.get(id)?.path || id,
        count,
      }));

    // Most importing (high out-degree)
    const mostImporting = [...outDegree.entries()]
      .filter(([, count]) => count > 0)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([id, count]) => ({
        path: nodeById.get(id)?.path || id,
        count,
      }));

    // Isolated files (no imports and not imported)
    const isolatedFiles = fileNodes
      .filter((n) => (inDegree.get(n.id) || 0) === 0 && (outDegree.get(n.id) || 0) === 0)
      .map((n) => n.path);

    // Circular dependency detection via DFS
    const circularDeps = this.findCircularDeps(fileNodes, importEdges);

    return {
      circularDeps,
      mostImported,
      mostImporting,
      isolatedFiles,
      totalImports: importEdges.length,
    };
  }

  private findCircularDeps(
    nodes: GraphNode[],
    edges: GraphEdge[]
  ): string[][] {
    const adj = new Map<string, string[]>();
    for (const node of nodes) adj.set(node.id, []);
    for (const edge of edges) {
      const targets = adj.get(edge.from);
      if (targets) targets.push(edge.to);
    }

    const cycles: string[][] = [];
    const visited = new Set<string>();
    const pathSet = new Set<string>();
    const path: string[] = [];

    const nodeById = new Map(nodes.map((n) => [n.id, n]));

    const dfs = (nodeId: string): void => {
      if (pathSet.has(nodeId)) {
        // Found a cycle — extract it
        const cycleStart = path.indexOf(nodeId);
        const cycle = path
          .slice(cycleStart)
          .map((id) => nodeById.get(id)?.path?.split(/[\\/]/).slice(-2).join("/") || id);
        cycles.push(cycle);
        return;
      }
      if (visited.has(nodeId)) return;

      visited.add(nodeId);
      pathSet.add(nodeId);
      path.push(nodeId);

      for (const neighbor of adj.get(nodeId) || []) {
        dfs(neighbor);
      }

      path.pop();
      pathSet.delete(nodeId);
    };

    for (const node of nodes) {
      if (!visited.has(node.id)) {
        dfs(node.id);
      }
    }

    return cycles.slice(0, 10); // Limit to 10 cycles
  }

  formatReport(report: DependencyReport): string {
    const lines: string[] = ["# Dependency Analysis", ""];

    lines.push(`**Total imports:** ${report.totalImports}`);
    lines.push(`**Isolated files:** ${report.isolatedFiles.length}`);
    lines.push("");

    if (report.mostImported.length) {
      lines.push("## Most Imported Files");
      for (const { path, count } of report.mostImported.slice(0, 5)) {
        lines.push(`- \`${path.split(/[\\/]/).slice(-3).join("/")}\` — imported ${count}×`);
      }
      lines.push("");
    }

    if (report.circularDeps.length) {
      lines.push("## ⚠️ Circular Dependencies");
      for (const cycle of report.circularDeps.slice(0, 5)) {
        lines.push(`- ${cycle.join(" → ")} → …`);
      }
      lines.push("");
    }

    return lines.join("\n");
  }
}
