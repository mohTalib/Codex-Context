import * as path from "path";

import { CodeChunk } from "shared/types";
import { MAX_CHUNK_TOKENS, CHUNK_OVERLAP_LINES } from "shared/constants";

const APPROX_CHARS_PER_TOKEN = 4;
const MAX_CHARS = MAX_CHUNK_TOKENS * APPROX_CHARS_PER_TOKEN;

/**
 * Chunk a source file into semantically meaningful pieces for embedding.
 * Strategy (in priority):
 *  1. Function / class blocks
 *  2. Sliding window over remaining lines
 */
export function chunkFile(filePath: string, content: string): CodeChunk[] {
  const ext = path.extname(filePath).toLowerCase();
  const lines = content.split("\n");

  const chunks: CodeChunk[] = [];

  // ─── Semantic blocks ──────────────────────────────────────────

  const blocks = extractSemanticBlocks(filePath, content, ext);

  const coveredLines = new Set<number>();
  for (const b of blocks) {
    // Split blocks that are too large
    const blockLines = lines.slice(b.start, b.end);
    const subChunks = splitIntoSubChunks(blockLines, b.start);

    for (const sc of subChunks) {
      const chunk: CodeChunk = {
        id: chunkId(filePath, sc.start),
        filePath,
        content: sc.lines.join("\n"),
        startLine: sc.start + 1,
        endLine: sc.start + sc.lines.length,
        chunkType: b.type,
        name: b.name,
      };
      chunks.push(chunk);
      for (let i = sc.start; i < sc.start + sc.lines.length; i++) {
        coveredLines.add(i);
      }
    }
  }

  // ─── Sliding window for uncovered lines ───────────────────────

  const uncoveredLines: { lineIdx: number; text: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!coveredLines.has(i) && lines[i].trim()) {
      uncoveredLines.push({ lineIdx: i, text: lines[i] });
    }
  }

  if (uncoveredLines.length) {
    // Group into contiguous runs then chunk
    let run: typeof uncoveredLines = [];
    const flush = () => {
      if (!run.length) return;
      const text = run.map((r) => r.text).join("\n");
      if (text.trim()) {
        const chunk: CodeChunk = {
          id: chunkId(filePath, run[0].lineIdx),
          filePath,
          content: text,
          startLine: run[0].lineIdx + 1,
          endLine: run[run.length - 1].lineIdx + 1,
          chunkType: "block",
        };
        chunks.push(chunk);
      }
      run = [];
    };

    for (let i = 0; i < uncoveredLines.length; i++) {
      run.push(uncoveredLines[i]);
      if (run.join("").length > MAX_CHARS) {
        flush();
        // Overlap
        if (uncoveredLines[i - CHUNK_OVERLAP_LINES]) {
          run = uncoveredLines.slice(
            Math.max(0, i - CHUNK_OVERLAP_LINES),
            i + 1
          );
        }
      }
    }
    flush();
  }

  // ─── Always include a file-level summary chunk ────────────────

  const summaryLines = lines.filter((l) => l.trim()).slice(0, 30);
  if (summaryLines.length) {
    chunks.unshift({
      id: chunkId(filePath, -1),
      filePath,
      content: `FILE: ${path.basename(filePath)}\n\n${summaryLines.join("\n")}`,
      startLine: 1,
      endLine: Math.min(30, lines.length),
      chunkType: "file",
      name: path.basename(filePath),
    });
  }

  return dedupeChunks(chunks);
}

// ─── Semantic block extraction ────────────────────────────────────

interface Block {
  start: number;
  end: number;
  type: CodeChunk["chunkType"];
  name?: string;
}

function extractSemanticBlocks(
  filePath: string,
  content: string,
  ext: string
): Block[] {
  const blocks: Block[] = [];
  const lines = content.split("\n");

  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"].includes(ext)) {
    extractJSBlocks(lines, blocks);
  } else if (ext === ".py") {
    extractPyBlocks(lines, blocks);
  } else {
    extractGenericBlocks(lines, blocks);
  }

  return blocks;
}

function extractJSBlocks(lines: string[], blocks: Block[]) {
  const classRe =
    /^(?:export\s+)?(?:abstract\s+)?class\s+(\w+)/;
  const fnRe =
    /^(?:export\s+)?(?:async\s+)?function\s+(\w+)/;
  const arrowRe =
    /^(?:export\s+)?(?:const|let)\s+(\w+)\s*=\s*(?:async\s+)?\(/;

  let braceDepth = 0;
  let blockStart = -1;
  let blockName = "";
  let blockType: CodeChunk["chunkType"] = "block";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    braceDepth += (line.match(/{/g) || []).length;
    braceDepth -= (line.match(/}/g) || []).length;

    const classM = line.match(classRe);
    const fnM = line.match(fnRe);
    const arrowM = line.match(arrowRe);

    if ((classM || fnM || arrowM) && blockStart === -1) {
      blockStart = i;
      blockName = (classM || fnM || arrowM)![1];
      blockType = classM ? "class" : "function";
    }

    if (blockStart !== -1 && braceDepth === 0 && i > blockStart) {
      blocks.push({ start: blockStart, end: i + 1, type: blockType, name: blockName });
      blockStart = -1;
      blockName = "";
    }
  }
}

function extractPyBlocks(lines: string[], blocks: Block[]) {
  const defRe = /^(\s*)(?:async\s+)?def\s+(\w+)/;
  const classRe = /^(\s*)class\s+(\w+)/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const defM = line.match(defRe);
    const classM = line.match(classRe);

    if (defM || classM) {
      const m = (defM || classM)!;
      const indent = m[1].length;
      let end = i + 1;
      while (end < lines.length) {
        const nextLine = lines[end];
        if (nextLine.trim() === "") { end++; continue; }
        const nextIndent = (nextLine.match(/^(\s*)/) || ["", ""])[1].length;
        if (nextIndent <= indent && end > i + 1) break;
        end++;
      }
      blocks.push({
        start: i,
        end,
        type: defM ? "function" : "class",
        name: m[2],
      });
    }
  }
}

function extractGenericBlocks(lines: string[], blocks: Block[]) {
  // Window-based fallback for unsupported languages
  const windowSize = 40;
  for (let i = 0; i < lines.length; i += windowSize - CHUNK_OVERLAP_LINES) {
    blocks.push({
      start: i,
      end: Math.min(i + windowSize, lines.length),
      type: "block",
    });
  }
}

// ─── Helpers ──────────────────────────────────────────────────────

function splitIntoSubChunks(
  lines: string[],
  startOffset: number
): { start: number; lines: string[] }[] {
  const chunks: { start: number; lines: string[] }[] = [];
  let current: string[] = [];
  let currentStart = startOffset;
  let currentLen = 0;

  for (let i = 0; i < lines.length; i++) {
    current.push(lines[i]);
    currentLen += lines[i].length;

    if (currentLen >= MAX_CHARS) {
      chunks.push({ start: currentStart, lines: current });
      // Overlap
      current = lines.slice(Math.max(0, i - CHUNK_OVERLAP_LINES), i + 1);
      currentStart = startOffset + Math.max(0, i - CHUNK_OVERLAP_LINES);
      currentLen = current.join("").length;
    }
  }

  if (current.length) {
    chunks.push({ start: currentStart, lines: current });
  }

  return chunks;
}

function chunkId(filePath: string, lineOffset: number): string {
  return `chunk::${filePath}::${lineOffset}`;
}

function dedupeChunks(chunks: CodeChunk[]): CodeChunk[] {
  const seen = new Set<string>();
  return chunks.filter((c) => {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
}
