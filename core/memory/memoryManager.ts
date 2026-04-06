import * as fs from "fs";
import * as path from "path";
import { GraphRepo }     from "storage/repositories/graphRepo";
import { EmbeddingRepo } from "storage/repositories/embeddingRepo";
import { MemoryRepo }    from "storage/repositories/memoryRepo";
import { ReadmeRepo }    from "storage/repositories/readmeRepo";
import { GraphBuilder }  from "core/graph/graphBuilder";
import { ClaudeClient }  from "core/ai/claudeClient";
import { ReadmeGenerator } from "core/ai/readmeGenerator";
import { ContextBuilder }  from "./contextBuilder";
import { TechStackDetector } from "core/analysis/techStackDetector";
import { chunkFile } from "core/embeddings/chunker";
import { BuiltContext, Decision, MemoryEntry } from "shared/types";
import { Logger } from "extension/src/utils/logger";
import { MAX_FILE_SIZE_BYTES } from "shared/constants";

export interface IndexingProgress {
  phase: "scanning" | "graph" | "readmes" | "indexing" | "done";
  current: number;
  total: number;
  message: string;
}

export class MemoryManager {
  private graphBuilder:   GraphBuilder;
  private contextBuilder: ContextBuilder;
  private readmeGen:      ReadmeGenerator;
  private allFiles:       string[] = [];

  constructor(
    private graphRepo:     GraphRepo,
    private embeddingRepo: EmbeddingRepo,
    private memoryRepo:    MemoryRepo,
    private readmeRepo:    ReadmeRepo,
    private claude:        ClaudeClient
  ) {
    this.graphBuilder   = new GraphBuilder(graphRepo);
    this.contextBuilder = new ContextBuilder(graphRepo, memoryRepo, readmeRepo, this.graphBuilder);
    this.readmeGen      = new ReadmeGenerator(claude, graphRepo, readmeRepo);
  }

  async indexProject(files: string[], rootPath: string, onProgress?: (p: IndexingProgress) => void): Promise<void> {
    this.allFiles = files;
    const report = (phase: IndexingProgress["phase"], current: number, total: number, message: string) =>
      onProgress?.({ phase, current, total, message });

    report("graph", 0, files.length, "Building code graph...");
    await this.graphBuilder.buildGraph(files, (c, t, f) =>
      report("graph", c, t, `Graph: ${path.basename(f)}`)
    );

    report("readmes", 0, 1, "Generating .ai-context.md files with Claude...");
    const readmeResults = await this.readmeGen.generateAll(files, rootPath,
      (done, total, dir) => report("readmes", done, total, `README: ${dir}`)
    );

    const generated = readmeResults.filter((r) => !r.skipped).length;
    Logger.info(`MemoryManager: generated ${generated} READMEs`);

    report("indexing", 0, files.length, "Building search index...");
    for (let i = 0; i < files.length; i++) {
      const filePath = files[i];
      report("indexing", i + 1, files.length, `Indexing: ${path.basename(filePath)}`);
      try {
        const stat = fs.statSync(filePath);
        if (stat.size > MAX_FILE_SIZE_BYTES) continue;
        const content = fs.readFileSync(filePath, "utf-8");
        const chunks = chunkFile(filePath, content);
        for (const chunk of chunks) this.embeddingRepo.upsertChunk(chunk);
      } catch {}
    }

    this.contextBuilder.invalidateIndex();

    const detector = new TechStackDetector(rootPath);
    const techStack = await detector.detect();
    this.memoryRepo.setMeta("techStack", JSON.stringify(techStack));
    this.memoryRepo.setMeta("lastIndexed", new Date().toISOString());
    this.memoryRepo.setMeta("fileCount", String(files.length));
    this.memoryRepo.setMeta("rootPath", rootPath);

    report("done", files.length, files.length, `Done! ${generated} READMEs generated`);
    Logger.info("MemoryManager: indexing complete");
  }

  async reindexFile(filePath: string, allFilePaths: string[]): Promise<void> {
    this.allFiles = allFilePaths;
    const rootPath = this.memoryRepo.getMeta("rootPath") || path.dirname(filePath);

    await this.graphBuilder.reindexFile(filePath, allFilePaths);

    this.embeddingRepo.deleteChunksByFile(filePath);
    try {
      const content = fs.readFileSync(filePath, "utf-8");
      const chunks = chunkFile(filePath, content);
      for (const chunk of chunks) this.embeddingRepo.upsertChunk(chunk);
    } catch {}

    try {
      await this.readmeGen.regenerateForFile(filePath, rootPath);
    } catch (err: any) {
      Logger.warn(`MemoryManager: README regen failed: ${err.message}`);
    }

    this.contextBuilder.invalidateIndex();
  }

  async regenerateAllReadmes(rootPath: string): Promise<number> {
    if (!this.allFiles.length) return 0;
    const results = await this.readmeGen.generateAll(this.allFiles, rootPath);
    this.contextBuilder.invalidateIndex();
    return results.filter((r) => !r.skipped).length;
  }

  async buildContext(prompt: string): Promise<BuiltContext> {
    return this.contextBuilder.buildContext(prompt, this.allFiles);
  }

  recordDecision(description: string, rationale: string, filesChanged: string[]): Decision {
    return this.memoryRepo.addDecision({ description, rationale, filesChanged });
  }

  getRecentMemory(limit = 20): MemoryEntry[] { return this.memoryRepo.getRecentMemory(limit); }
  getRecentDecisions(limit = 10): Decision[] { return this.memoryRepo.getRecentDecisions(limit); }
  searchMemory(keyword: string): MemoryEntry[] { return this.memoryRepo.searchMemory(keyword); }

  getStats() {
    return {
      fileCount:     parseInt(this.memoryRepo.getMeta("fileCount") || "0"),
      lastIndexed:   this.memoryRepo.getMeta("lastIndexed"),
      nodeCount:     this.graphRepo.getAllNodes().length,
      readmeCount:   this.readmeRepo.getCount(),
      readmeTokens:  this.readmeRepo.getTotalTokenCount(),
      decisionCount: this.memoryRepo.getRecentDecisions(999).length,
    };
  }
}
