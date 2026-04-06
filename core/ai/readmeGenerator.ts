import * as fs from "fs";
import * as path from "path";
import { ClaudeClient } from "./claudeClient";
import { GraphRepo } from "storage/repositories/graphRepo";
import { ReadmeRepo } from "storage/repositories/readmeRepo";
import {
  AI_README_FILENAME,
  AI_README_HEADER,
  MAX_DIR_CONTENT_FOR_GENERATION,
  CLAUDE_MAX_TOKENS,
  SUPPORTED_EXTENSIONS,
} from "shared/constants";
import { ReadmeGenerationResult, DirectoryReadme } from "shared/types";
import { Logger } from "extension/src/utils/logger";

const SYSTEM_PROMPT = `You are an expert software architect writing technical documentation for an AI coding assistant.
Your job is to write a concise, structured .ai-context.md file for a directory in a software project.

This file will be read by AI models (Claude, GPT-4, Cursor, etc.) to understand the codebase before answering developer questions.

Rules:
- Be precise and technical — no filler words
- Focus on WHAT each file/function does and WHY it exists
- Highlight key interfaces, exported functions/classes, and critical logic
- Note important dependencies and relationships to other directories
- Use markdown with clear sections
- Keep total output under 600 words
- Never include obvious boilerplate descriptions ("this file handles X")
- Write as if explaining to a senior engineer joining the team today`;

export class ReadmeGenerator {
  constructor(
    private claude: ClaudeClient,
    private graphRepo: GraphRepo,
    private readmeRepo: ReadmeRepo
  ) {}

  /**
   * Generate .ai-context.md for every directory in the file list.
   * Groups files by directory, then generates one README per dir.
   */
  async generateAll(
    files: string[],
    rootPath: string,
    onProgress?: (done: number, total: number, dir: string) => void
  ): Promise<ReadmeGenerationResult[]> {
    // Group files by directory
    const byDir = groupByDirectory(files, rootPath);
    const dirs = [...byDir.entries()];
    const results: ReadmeGenerationResult[] = [];

    Logger.info(`ReadmeGenerator: generating READMEs for ${dirs.length} directories`);

    for (let i = 0; i < dirs.length; i++) {
      const [dirPath, dirFiles] = dirs[i];
      const relDir = path.relative(rootPath, dirPath) || ".";
      onProgress?.(i + 1, dirs.length, relDir);

      try {
        const result = await this.generateForDirectory(
          dirPath,
          dirFiles,
          rootPath
        );
        results.push(result);
      } catch (err: any) {
        Logger.warn(`ReadmeGenerator: failed for ${relDir}: ${err.message}`);
        results.push({
          dirPath,
          filePath: path.join(dirPath, AI_README_FILENAME),
          content: "",
          skipped: true,
          reason: err.message,
        });
      }
    }

    // Also generate a root-level project README
    try {
      await this.generateRootReadme(rootPath, files, results);
    } catch (err: any) {
      Logger.warn(`ReadmeGenerator: root README failed: ${err.message}`);
    }

    return results;
  }

  /**
   * Regenerate the README for a single directory (called on file save).
   */
  async regenerateForFile(
    changedFile: string,
    rootPath: string
  ): Promise<ReadmeGenerationResult | null> {
    const dirPath = path.dirname(changedFile);

    // Collect all source files in this directory
    const dirFiles = this.getSourceFilesInDir(dirPath);
    if (!dirFiles.length) return null;

    Logger.info(
      `ReadmeGenerator: updating README for ${path.relative(rootPath, dirPath)}`
    );

    return this.generateForDirectory(dirPath, dirFiles, rootPath);
  }

  // ─── Core generation ──────────────────────────────────────────

  private async generateForDirectory(
    dirPath: string,
    files: string[],
    rootPath: string
  ): Promise<ReadmeGenerationResult> {
    const relDir = path.relative(rootPath, dirPath) || "root";
    const outFile = path.join(dirPath, AI_README_FILENAME);

    // Build source context to send Claude
    const sourceContext = this.buildSourceContext(files, dirPath, rootPath);

    // Get graph data for this directory
    const graphContext = this.buildGraphContext(dirPath);

    // Check if existing README is still valid (no changes)
    const existing = this.readmeRepo.getByDir(dirPath);
    if (existing) {
      const currentFileHash = hashFiles(files);
      if (existing.filesIncluded.join("|") === currentFileHash && existing.version > 0) {
        // Files unchanged — skip re-generation
        return {
          dirPath,
          filePath: outFile,
          content: existing.content,
          skipped: true,
          reason: "No file changes detected",
        };
      }
    }

    const userMessage = buildGenerationPrompt(relDir, sourceContext, graphContext);

    // Generate with Claude
    const content = await this.claude.complete(SYSTEM_PROMPT, userMessage, CLAUDE_MAX_TOKENS);

    // Prepend auto-generated header
    const finalContent = `${AI_README_HEADER}\n${content.trim()}\n`;

    // Write to disk
    fs.writeFileSync(outFile, finalContent, "utf-8");
    Logger.info(`ReadmeGenerator: wrote ${outFile}`);

    // Persist to DB
    const record: DirectoryReadme = {
      id: `readme::${dirPath}`,
      dirPath,
      relativePath: relDir,
      content: finalContent,
      filesIncluded: files,
      tokenCount: estimateTokens(finalContent),
      generatedAt: new Date().toISOString(),
      version: (existing?.version ?? 0) + 1,
    };
    this.readmeRepo.upsert(record);

    return { dirPath, filePath: outFile, content: finalContent, skipped: false };
  }

  private async generateRootReadme(
    rootPath: string,
    allFiles: string[],
    dirResults: ReadmeGenerationResult[]
  ): Promise<void> {
    const outFile = path.join(rootPath, AI_README_FILENAME);

    // Collect all sub-directory summaries
    const subSummaries = dirResults
      .filter((r) => !r.skipped && r.content)
      .map((r) => {
        const rel = path.relative(rootPath, r.dirPath) || ".";
        // Extract just the first 150 chars of each sub-readme
        const firstLine = r.content
          .split("\n")
          .filter((l) => l.trim() && !l.startsWith("<!--") && !l.startsWith("#"))
          .slice(0, 3)
          .join(" ")
          .slice(0, 200);
        return `- **${rel}/** — ${firstLine}`;
      })
      .join("\n");

    const graph = this.graphRepo.getFullGraph();
    const fileNodes  = graph.nodes.filter((n) => n.type === "file").length;
    const funcNodes  = graph.nodes.filter((n) => n.type === "function").length;
    const classNodes = graph.nodes.filter((n) => n.type === "class").length;

    const prompt = `Generate a root-level .ai-context.md for this project.

## Project Stats
- Total source files: ${allFiles.length}
- Symbols: ${funcNodes} functions, ${classNodes} classes, ${fileNodes} files in graph

## Directory Summaries
${subSummaries || "No subdirectory READMEs generated yet."}

Write a concise root README covering:
1. What this project does (1-2 sentences)
2. High-level architecture and data flow
3. Key directories and their responsibilities
4. Entry points and main execution paths
5. Critical patterns/conventions used in this codebase`;

    const content = await this.claude.complete(SYSTEM_PROMPT, prompt, 2000);
    const finalContent = `${AI_README_HEADER}\n${content.trim()}\n`;
    fs.writeFileSync(outFile, finalContent, "utf-8");

    this.readmeRepo.upsert({
      id: `readme::${rootPath}`,
      dirPath: rootPath,
      relativePath: ".",
      content: finalContent,
      filesIncluded: allFiles.slice(0, 50),
      tokenCount: estimateTokens(finalContent),
      generatedAt: new Date().toISOString(),
      version: 1,
    });

    Logger.info(`ReadmeGenerator: wrote root ${outFile}`);
  }

  // ─── Context builders ─────────────────────────────────────────

  private buildSourceContext(
    files: string[],
    dirPath: string,
    rootPath: string
  ): string {
    const chunks: string[] = [];
    let totalChars = 0;

    for (const f of files) {
      if (totalChars >= MAX_DIR_CONTENT_FOR_GENERATION) break;
      try {
        const rel = path.relative(rootPath, f);
        const content = fs.readFileSync(f, "utf-8");
        const trimmed = content.slice(0, 4000); // max 4k chars per file
        chunks.push(`### ${rel}\n\`\`\`\n${trimmed}\n\`\`\``);
        totalChars += trimmed.length;
      } catch {}
    }

    return chunks.join("\n\n");
  }

  private buildGraphContext(dirPath: string): string {
    const allNodes = this.graphRepo.getAllNodes();
    const dirNodes = allNodes.filter((n) => n.path.startsWith(dirPath));

    if (!dirNodes.length) return "";

    const functions  = dirNodes.filter((n) => n.type === "function").map((n) => n.name);
    const classes    = dirNodes.filter((n) => n.type === "class").map((n) => n.name);
    const interfaces = dirNodes.filter((n) => n.type === "interface").map((n) => n.name);

    const lines: string[] = ["Graph data:"];
    if (functions.length)  lines.push(`Functions: ${functions.join(", ")}`);
    if (classes.length)    lines.push(`Classes: ${classes.join(", ")}`);
    if (interfaces.length) lines.push(`Interfaces: ${interfaces.join(", ")}`);

    return lines.join("\n");
  }

  private getSourceFilesInDir(dirPath: string): string[] {
    try {
      return fs
        .readdirSync(dirPath)
        .filter((name) => {
          const ext = path.extname(name).replace(".", "").toLowerCase();
          return SUPPORTED_EXTENSIONS.includes(ext);
        })
        .map((name) => path.join(dirPath, name));
    } catch {
      return [];
    }
  }
}

// ─── Prompt builder ────────────────────────────────────────────────

function buildGenerationPrompt(
  relDir: string,
  sourceContext: string,
  graphContext: string
): string {
  return `Generate a .ai-context.md file for the directory: \`${relDir}\`

${graphContext ? `## Symbol Graph\n${graphContext}\n\n` : ""}## Source Files
${sourceContext}

---

Write the .ai-context.md now. Structure it as:
# ${relDir === "." ? "Project Root" : relDir}
Brief 1-sentence purpose.

## Purpose
What this directory is responsible for.

## Key Exports
The most important functions/classes/types exported from here, with brief descriptions.

## Internal Logic
Any notable algorithms, patterns, or non-obvious implementation details.

## Dependencies
What this module depends on (other dirs/packages) and what depends on it.

## Notes
Any gotchas, TODOs, or architectural decisions documented in the code.`;
}

// ─── Helpers ──────────────────────────────────────────────────────

function groupByDirectory(
  files: string[],
  rootPath: string
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const f of files) {
    const dir = path.dirname(f);
    const arr = map.get(dir) || [];
    arr.push(f);
    map.set(dir, arr);
  }
  return map;
}

function hashFiles(files: string[]): string {
  return files.slice().sort().join("|");
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
