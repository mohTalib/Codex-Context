import { MemoryRepo } from "storage/repositories/memoryRepo";
import { Decision } from "shared/types";

/**
 * DecisionTracker provides a rich interface for managing
 * architectural and implementation decisions over time.
 */
export class DecisionTracker {
  constructor(private repo: MemoryRepo) {}

  record(
    description: string,
    rationale: string,
    filesChanged: string[] = []
  ): Decision {
    return this.repo.addDecision({ description, rationale, filesChanged });
  }

  getAll(limit = 50): Decision[] {
    return this.repo.getRecentDecisions(limit);
  }

  search(keyword: string): Decision[] {
    const all = this.repo.getRecentDecisions(200);
    const q = keyword.toLowerCase();
    return all.filter(
      (d) =>
        d.description.toLowerCase().includes(q) ||
        d.rationale.toLowerCase().includes(q) ||
        d.filesChanged.some((f) => f.toLowerCase().includes(q))
    );
  }

  /** Format all decisions as a markdown document */
  exportAsMarkdown(): string {
    const decisions = this.getAll();
    if (!decisions.length) return "# Decisions\n\nNo decisions recorded yet.";

    const lines = ["# Architectural Decisions", ""];

    for (const d of decisions) {
      lines.push(`## ${d.description}`);
      lines.push(`**Date:** ${d.timestamp.slice(0, 10)}`);
      lines.push("");
      if (d.rationale) {
        lines.push(`**Rationale:** ${d.rationale}`);
        lines.push("");
      }
      if (d.filesChanged.length) {
        lines.push("**Files:**");
        for (const f of d.filesChanged) {
          lines.push(`- \`${f}\``);
        }
        lines.push("");
      }
      lines.push("---", "");
    }

    return lines.join("\n");
  }

  /** Delete a decision by id */
  delete(id: string): void {
    this.repo.deleteDecision(id);
  }
}
