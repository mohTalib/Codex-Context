import * as fs from "fs";
import * as path from "path";

import { GraphNode } from "shared/types";

// ─── Language-aware extractors ────────────────────────────────────

interface ExtractResult {
  nodes: GraphNode[];
}

/** Extract semantic nodes from a source file */
export function extractNodes(filePath: string, content: string): GraphNode[] {
  const ext = path.extname(filePath).toLowerCase();
  const nodes: GraphNode[] = [];

  // Always create a file-level node
  const lines = content.split("\n");
  const fileNode: GraphNode = {
    id: fileId(filePath),
    type: "file",
    name: path.basename(filePath),
    path: filePath,
    startLine: 1,
    endLine: lines.length,
  };
  nodes.push(fileNode);

  // Language-specific extraction
  const extracted =
    isTypeScript(ext) || isJavaScript(ext)
      ? extractTSJS(filePath, content)
      : isPython(ext)
      ? extractPython(filePath, content)
      : isGo(ext)
      ? extractGo(filePath, content)
      : { nodes: [] };

  nodes.push(...extracted.nodes);
  return nodes;
}

// ─── TypeScript / JavaScript ──────────────────────────────────────

function extractTSJS(filePath: string, content: string): ExtractResult {
  const nodes: Omit<GraphNode, "id">[] = [];
  const lines = content.split("\n");

  // Functions (function declarations and arrow functions assigned to const/let)
  const fnPatterns = [
    // function foo(...) { / async function foo(...)
    /^(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*(<[^>]*>)?\s*\(([^)]*)\)/,
    // export const foo = (...) =>
    /^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?\(([^)]*)\)\s*(?::\s*\S+)?\s*=>/,
    // export const foo = async function
    /^(?:export\s+)?(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s+)?function/,
  ];

  // Classes
  const classPattern =
    /^(?:export\s+)?(?:abstract\s+)?class\s+(\w+)(?:\s+extends\s+(\w+))?(?:\s+implements\s+([\w,\s]+))?/;

  // Interfaces
  const interfacePattern = /^(?:export\s+)?interface\s+(\w+)(?:\s+extends\s+([\w,\s]+))?/;

  // Methods inside a class
  const methodPattern =
    /^\s+(?:public|private|protected|static|async|readonly|\s)*(?:async\s+)?(\w+)\s*(?:<[^>]*>)?\s*\(([^)]*)\)\s*(?::\s*\S+)?(?:\s*\{|$)/;

  let inClass = false;
  let classDepth = 0;
  let braceDepth = 0;
  let currentClass = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    const lineNum = i + 1;

    // Track brace depth for class membership
    braceDepth += (line.match(/{/g) || []).length;
    braceDepth -= (line.match(/}/g) || []).length;

    const classMatch = line.match(classPattern);
    if (classMatch) {
      inClass = true;
      classDepth = braceDepth;
      currentClass = classMatch[1];
      const docComment = lookBackForComment(lines, i);
      nodes.push({
        type: "class",
        name: classMatch[1],
        path: filePath,
        startLine: lineNum,
        endLine: findClosingBrace(lines, i),
        signature: line.trim(),
        docComment,
      });
      continue;
    }

    if (inClass && braceDepth < classDepth) {
      inClass = false;
      currentClass = "";
    }

    const ifaceMatch = line.match(interfacePattern);
    if (ifaceMatch) {
      nodes.push({
        type: "interface",
        name: ifaceMatch[1],
        path: filePath,
        startLine: lineNum,
        endLine: findClosingBrace(lines, i),
        signature: line.trim(),
        docComment: lookBackForComment(lines, i),
      });
      continue;
    }

    for (const pattern of fnPatterns) {
      const match = line.match(pattern);
      if (match && match[1] && !match[1].startsWith("_")) {
        nodes.push({
          type: "function",
          name: inClass ? `${currentClass}.${match[1]}` : match[1],
          path: filePath,
          startLine: lineNum,
          endLine: findClosingBrace(lines, i),
          signature: line.trim().slice(0, 120),
          docComment: lookBackForComment(lines, i),
        });
        break;
      }
    }
  }

  // Give each node a deterministic id
  const withIds: GraphNode[] = nodes.map((n) => ({
    ...n,
    id: nodeId(filePath, n.name, n.startLine ?? 0),
  }));

  return { nodes: withIds };
}

// ─── Python ───────────────────────────────────────────────────────

function extractPython(filePath: string, content: string): ExtractResult {
  const nodes: Omit<GraphNode, "id">[] = [];
  const lines = content.split("\n");

  const fnPattern = /^(\s*)(?:async\s+)?def\s+(\w+)\s*\(/;
  const classPattern = /^class\s+(\w+)(?:\(([^)]*)\))?:/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    const classMatch = line.match(classPattern);
    if (classMatch) {
      nodes.push({
        type: "class",
        name: classMatch[1],
        path: filePath,
        startLine: lineNum,
        endLine: findPythonBlockEnd(lines, i),
        signature: line.trim(),
      });
      continue;
    }

    const fnMatch = line.match(fnPattern);
    if (fnMatch) {
      const indent = fnMatch[1].length;
      nodes.push({
        type: "function",
        name: fnMatch[2],
        path: filePath,
        startLine: lineNum,
        endLine: findPythonBlockEnd(lines, i),
        signature: line.trim().slice(0, 120),
      });
    }
  }

  return {
    nodes: nodes.map((n) => ({
      ...n,
      id: nodeId(filePath, n.name, n.startLine ?? 0),
    })),
  };
}

// ─── Go ───────────────────────────────────────────────────────────

function extractGo(filePath: string, content: string): ExtractResult {
  const nodes: Omit<GraphNode, "id">[] = [];
  const lines = content.split("\n");

  const fnPattern = /^func\s+(?:\(.*?\)\s+)?(\w+)\s*\(/;
  const structPattern = /^type\s+(\w+)\s+struct\s*{/;
  const ifacePattern = /^type\s+(\w+)\s+interface\s*{/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;

    const fnMatch = line.match(fnPattern);
    if (fnMatch) {
      nodes.push({
        type: "function",
        name: fnMatch[1],
        path: filePath,
        startLine: lineNum,
        endLine: findClosingBrace(lines, i),
        signature: line.trim(),
      });
      continue;
    }

    const structMatch = line.match(structPattern);
    if (structMatch) {
      nodes.push({
        type: "class",
        name: structMatch[1],
        path: filePath,
        startLine: lineNum,
        endLine: findClosingBrace(lines, i),
        signature: line.trim(),
      });
      continue;
    }

    const ifaceMatch = line.match(ifacePattern);
    if (ifaceMatch) {
      nodes.push({
        type: "interface",
        name: ifaceMatch[1],
        path: filePath,
        startLine: lineNum,
        endLine: findClosingBrace(lines, i),
        signature: line.trim(),
      });
    }
  }

  return {
    nodes: nodes.map((n) => ({
      ...n,
      id: nodeId(filePath, n.name, n.startLine ?? 0),
    })),
  };
}

// ─── Helpers ──────────────────────────────────────────────────────

export function fileId(filePath: string): string {
  return `file::${filePath}`;
}

function nodeId(filePath: string, name: string, line: number): string {
  return `${filePath}::${name}::${line}`;
}

function findClosingBrace(lines: string[], startIdx: number): number {
  let depth = 0;
  for (let i = startIdx; i < lines.length; i++) {
    depth += (lines[i].match(/{/g) || []).length;
    depth -= (lines[i].match(/}/g) || []).length;
    if (depth <= 0 && i > startIdx) return i + 1;
  }
  return lines.length;
}

function findPythonBlockEnd(lines: string[], startIdx: number): number {
  const startIndent = (lines[startIdx].match(/^(\s*)/) || ["", ""])[1].length;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === "") continue;
    const indent = (line.match(/^(\s*)/) || ["", ""])[1].length;
    if (indent <= startIndent) return i;
  }
  return lines.length;
}

function lookBackForComment(lines: string[], idx: number): string | undefined {
  const comments: string[] = [];
  let i = idx - 1;
  while (i >= 0) {
    const trimmed = lines[i].trim();
    if (
      trimmed.startsWith("//") ||
      trimmed.startsWith("*") ||
      trimmed.startsWith("/**") ||
      trimmed.startsWith("/*")
    ) {
      comments.unshift(trimmed);
      i--;
    } else {
      break;
    }
  }
  return comments.length ? comments.join("\n") : undefined;
}

// ─── Language detection ───────────────────────────────────────────

function isTypeScript(ext: string) {
  return [".ts", ".tsx"].includes(ext);
}
function isJavaScript(ext: string) {
  return [".js", ".jsx", ".mjs", ".cjs"].includes(ext);
}
function isPython(ext: string) {
  return ext === ".py";
}
function isGo(ext: string) {
  return ext === ".go";
}
