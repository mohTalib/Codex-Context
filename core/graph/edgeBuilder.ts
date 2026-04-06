import * as path from "path";
import { GraphEdge, GraphNode } from "shared/types";
import { fileId } from "./nodeExtractor";

/** Extract all edges for a file (imports, calls, defines, exports) */
export function extractEdges(
  filePath: string,
  content: string,
  allNodes: GraphNode[],
  allFilePaths: string[]
): GraphEdge[] {
  const edges: GraphEdge[] = [];
  const ext = path.extname(filePath).toLowerCase();

  // Build lookup of name → node id for call-edge resolution
  const nodeByName = new Map<string, string>();
  for (const node of allNodes) {
    nodeByName.set(node.name, node.id);
    // also register short-name (after last dot)
    const short = node.name.split(".").pop()!;
    if (!nodeByName.has(short)) nodeByName.set(short, node.id);
  }

  const fileNodeId = fileId(filePath);

  // ─── Import edges ─────────────────────────────────────────────

  const importedPaths = extractImports(filePath, content);
  for (const imp of importedPaths) {
    const resolvedId = resolveImportId(imp, filePath, allFilePaths);
    edges.push({
      from: fileNodeId,
      to: resolvedId,
      type: "imports",
    });
  }

  // ─── Define edges (file → its functions/classes) ──────────────

  const fileNodes = allNodes.filter(
    (n) => n.path === filePath && n.type !== "file"
  );
  for (const n of fileNodes) {
    edges.push({
      from: fileNodeId,
      to: n.id,
      type: "defines",
    });
  }

  // ─── Call edges ───────────────────────────────────────────────
  // Detect `foo(`, `this.foo(`, `Bar.foo(` patterns

  const callPattern = /(?:this\.)?(\w+)\s*\(/g;
  const lines = content.split("\n");
  const calledNames = new Set<string>();

  for (const line of lines) {
    let m: RegExpExecArray | null;
    while ((m = callPattern.exec(line)) !== null) {
      const name = m[1];
      // Skip keywords and short generic names
      if (
        JS_KEYWORDS.has(name) ||
        name.length <= 2 ||
        /^[A-Z]/.test(name) === false && name.length <= 3
      )
        continue;
      calledNames.add(name);
    }
  }

  for (const name of calledNames) {
    const targetId = nodeByName.get(name);
    if (targetId && targetId !== fileNodeId) {
      edges.push({
        from: fileNodeId,
        to: targetId,
        type: "calls",
        weight: 0.5,
      });
    }
  }

  // ─── Export edges ─────────────────────────────────────────────

  const exportPattern = /export\s+(?:default\s+)?(?:class|function|const|let|var|interface)\s+(\w+)/g;
  let em: RegExpExecArray | null;
  while ((em = exportPattern.exec(content)) !== null) {
    const targetId = nodeByName.get(em[1]);
    if (targetId) {
      edges.push({
        from: fileNodeId,
        to: targetId,
        type: "exports",
      });
    }
  }

  return dedupeEdges(edges);
}

// ─── Import path extraction ───────────────────────────────────────

export function extractImports(
  filePath: string,
  content: string
): string[] {
  const imports: string[] = [];
  const ext = path.extname(filePath).toLowerCase();

  if ([".ts", ".tsx", ".js", ".jsx", ".mjs"].includes(ext)) {
    // ES imports: import X from './foo' / import { X } from './foo'
    const esImport =
      /import\s+(?:[\w*{}\s,]+from\s+)?['"]([^'"]+)['"]/g;
    // require: require('./foo')
    const cjsRequire = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    // dynamic import
    const dynImport = /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

    for (const re of [esImport, cjsRequire, dynImport]) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(content)) !== null) {
        imports.push(m[1]);
      }
    }
  } else if (ext === ".py") {
    // from . import X / from .module import X / import module
    const pyImport = /^(?:from\s+(\S+)\s+import|import\s+(\S+))/gm;
    let m: RegExpExecArray | null;
    while ((m = pyImport.exec(content)) !== null) {
      imports.push(m[1] || m[2]);
    }
  } else if (ext === ".go") {
    // import "path/to/pkg" or import ( "a" "b" )
    const goImport = /["']([^'"]+)["']/g;
    const importBlock = content.match(/import\s*\([\s\S]*?\)/);
    if (importBlock) {
      let m: RegExpExecArray | null;
      while ((m = goImport.exec(importBlock[0])) !== null) {
        imports.push(m[1]);
      }
    }
  }

  return imports;
}

// ─── Import resolution ────────────────────────────────────────────

function resolveImportId(
  importPath: string,
  fromFile: string,
  allFilePaths: string[]
): string {
  // External / node_modules → keep as-is
  if (!importPath.startsWith(".")) {
    return `external::${importPath}`;
  }

  const dir = path.dirname(fromFile);
  const resolved = path.resolve(dir, importPath);

  // Try exact match first
  for (const fp of allFilePaths) {
    if (fp === resolved) return fileId(fp);
    // try with extensions
    for (const ext of [".ts", ".tsx", ".js", ".jsx", ".mjs"]) {
      if (fp === resolved + ext) return fileId(fp);
    }
    // try index file
    if (fp === path.join(resolved, "index.ts") ||
        fp === path.join(resolved, "index.js")) {
      return fileId(fp);
    }
  }

  // Unresolved local import
  return `unresolved::${importPath}`;
}

// ─── Dedupe ───────────────────────────────────────────────────────

function dedupeEdges(edges: GraphEdge[]): GraphEdge[] {
  const seen = new Set<string>();
  return edges.filter((e) => {
    const key = `${e.from}→${e.to}→${e.type}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ─── JS keywords to skip ─────────────────────────────────────────

const JS_KEYWORDS = new Set([
  "if", "else", "for", "while", "do", "switch", "case", "return", "typeof",
  "instanceof", "new", "delete", "void", "throw", "catch", "finally",
  "async", "await", "yield", "class", "extends", "super", "import",
  "export", "default", "const", "let", "var", "function", "try",
  "console", "Math", "Object", "Array", "String", "Number", "Boolean",
  "Promise", "Error", "JSON", "Date", "Symbol", "Map", "Set", "parseInt",
  "parseFloat", "setTimeout", "setInterval", "clearTimeout", "clearInterval",
]);
