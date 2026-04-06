import * as path from "path";
import * as fs from "fs";
import { BuiltContext, GraphNode, Decision, TechStack, DirectoryReadme, BM25SearchResult } from "shared/types";
import { GraphRepo } from "storage/repositories/graphRepo";
import { MemoryRepo } from "storage/repositories/memoryRepo";
import { ReadmeRepo } from "storage/repositories/readmeRepo";
import { BM25Index } from "core/search/bm25";
import { GraphBuilder } from "core/graph/graphBuilder";
import { Logger } from "extension/src/utils/logger";
import { MAX_CONTEXT_TOKENS, MAX_GRAPH_NODES_IN_CONTEXT, MAX_DECISIONS_IN_CONTEXT, AI_README_FILENAME } from "shared/constants";

const MAX_CONTEXT_CHARS = MAX_CONTEXT_TOKENS * 4;

export class ContextBuilder {
  private bm25: BM25Index = new BM25Index();
  private indexBuilt = false;
  private cachedSourceFiles: string[] = [];

  constructor(
    private graphRepo: GraphRepo,
    private memoryRepo: MemoryRepo,
    private readmeRepo: ReadmeRepo,
    private graphBuilder: GraphBuilder
  ) {}

  invalidateIndex(): void { this.indexBuilt = false; }

  async buildContext(userPrompt: string, allSourceFiles: string[] = []): Promise<BuiltContext> {
    if (allSourceFiles.length) this.cachedSourceFiles = allSourceFiles;
    if (!this.indexBuilt) await this.rebuildIndex(this.cachedSourceFiles);

    const graph = this.graphRepo.getFullGraph();
    const recentDecisions = this.memoryRepo.getRecentDecisions(MAX_DECISIONS_IN_CONTEXT);
    const relevantReadmes = this.readmeRepo.search(userPrompt, 5);
    const relevantNodes = this.graphBuilder.getRelevantNodes(graph, userPrompt, MAX_GRAPH_NODES_IN_CONTEXT);
    const bm25Results = this.bm25.search(userPrompt, 6);
    const techStackRaw = this.memoryRepo.getMeta("techStack");
    const techStack: TechStack = techStackRaw ? JSON.parse(techStackRaw)
      : { language: [], frameworks: [], databases: [], testingLibraries: [], buildTools: [], packageManager: "" };

    const relevantFiles = [...new Set([
      ...relevantReadmes.map((r) => r.dirPath),
      ...bm25Results.filter((r) => !r.isReadme).map((r) => r.filePath),
      ...relevantNodes.map((n) => n.path),
    ])].slice(0, 8);

    const graphSummary = this.graphBuilder.summarizeGraph(graph, MAX_GRAPH_NODES_IN_CONTEXT);
    const enhancedPrompt = this.format({ userPrompt, techStack, graphSummary, relevantNodes, relevantReadmes, bm25Results, recentDecisions });

    this.memoryRepo.addMemoryEntry({
      type: "context", prompt: userPrompt,
      summary: `Context: ${relevantReadmes.length} READMEs, ${relevantNodes.length} symbols`,
      filesAffected: relevantFiles, tags: extractTags(userPrompt),
    });

    const tokenCount = Math.ceil(enhancedPrompt.length / 4);
    Logger.info(`ContextBuilder: ~${tokenCount} tokens`);
    return { prompt: userPrompt, enhancedPrompt, relevantFiles, graphSummary, techStack, recentDecisions, tokenCount };
  }

  private format(args: { userPrompt: string; techStack: TechStack; graphSummary: string; relevantNodes: GraphNode[]; relevantReadmes: DirectoryReadme[]; bm25Results: BM25SearchResult[]; recentDecisions: Decision[] }): string {
    const sections: string[] = [];
    let used = 0;
    const push = (s: string) => { if (used + s.length > MAX_CONTEXT_CHARS * 0.95) return; sections.push(s); used += s.length; };

    if (args.techStack.language.length || args.techStack.frameworks.length) {
      push(["## TECH STACK",
        args.techStack.language.length   ? `Languages: ${args.techStack.language.join(", ")}` : "",
        args.techStack.frameworks.length ? `Frameworks: ${args.techStack.frameworks.join(", ")}` : "",
        args.techStack.databases.length  ? `Databases: ${args.techStack.databases.join(", ")}` : "",
        args.techStack.packageManager    ? `Package manager: ${args.techStack.packageManager}` : "",
      ].filter(Boolean).join("\n"));
    }

    if (args.relevantReadmes.length) {
      const readmeSection = args.relevantReadmes.slice(0, 5).map((r) =>
        `### 📁 ${r.relativePath || "."}\n${r.content.replace(/<!--.*?-->\n?/g, "").trim().slice(0, 1200)}`
      ).join("\n\n");
      push(`## CODEBASE CONTEXT (.ai-context.md files)\n${readmeSection}`);
    }

    push(`## PROJECT STRUCTURE\n${args.graphSummary}`);

    if (args.relevantNodes.length) {
      push(`## RELEVANT SYMBOLS\n` + args.relevantNodes.slice(0, 12).map((n) =>
        `- ${n.type}: \`${n.name}\` in ${n.path.split(/[\\/]/).slice(-3).join("/")}${n.signature ? ` — ${n.signature.slice(0, 80)}` : ""}`
      ).join("\n"));
    }

    const sourceHits = args.bm25Results.filter((r) => !r.isReadme).slice(0, 4);
    if (sourceHits.length) {
      push("## RELEVANT CODE\n" + sourceHits.map((hit) =>
        `\n### ${hit.filePath.split(/[\\/]/).slice(-3).join("/")}\n\`\`\`\n${hit.excerpt.slice(0, 600)}\n\`\`\``
      ).join("\n"));
    }

    if (args.recentDecisions.length) {
      push(`## PAST DECISIONS\n` + args.recentDecisions.map(
        (d) => `- [${d.timestamp.slice(0, 10)}] ${d.description}${d.rationale ? `\n  Rationale: ${d.rationale.slice(0, 100)}` : ""}`
      ).join("\n"));
    }

    sections.push(`## USER REQUEST\n${args.userPrompt}`);
    return sections.join("\n\n");
  }

  private async rebuildIndex(sourceFiles: string[]): Promise<void> {
    const readmeFiles: string[] = [];
    const seen = new Set<string>();
    for (const f of sourceFiles) {
      const dir = path.dirname(f);
      if (!seen.has(dir)) {
        seen.add(dir);
        const rm = path.join(dir, AI_README_FILENAME);
        if (fs.existsSync(rm)) readmeFiles.push(rm);
      }
    }
    this.bm25.build(sourceFiles, readmeFiles);
    this.indexBuilt = true;
    Logger.info(`ContextBuilder: BM25 indexed ${sourceFiles.length} sources + ${readmeFiles.length} READMEs`);
  }
}

function extractTags(prompt: string): string[] {
  return ["auth","login","oauth","database","db","sql","api","endpoint","route","rest","graphql",
    "test","refactor","optimize","bug","fix","ui","component","deploy","docker"]
    .filter(k => prompt.toLowerCase().includes(k));
}
