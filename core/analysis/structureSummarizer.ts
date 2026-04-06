import * as fs from "fs";
import * as path from "path";
import { ProjectStructure, DirectoryInfo } from "shared/types";
import { IGNORED_DIRS } from "shared/constants";

export class StructureSummarizer {
  summarize(rootPath: string, files: string[]): ProjectStructure {
    // Count lines
    let totalLines = 0;
    for (const f of files) {
      try {
        const content = fs.readFileSync(f, "utf-8");
        totalLines += content.split("\n").length;
      } catch {}
    }

    // Directory breakdown
    const dirMap = new Map<string, number>();
    for (const f of files) {
      const dir = path.relative(rootPath, path.dirname(f));
      dirMap.set(dir, (dirMap.get(dir) || 0) + 1);
    }

    const directories: DirectoryInfo[] = Array.from(dirMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([p, count]) => ({
        path: p || ".",
        fileCount: count,
        purpose: guessPurpose(p),
      }));

    // Entry points
    const entryPoints = files
      .filter((f) => {
        const base = path.basename(f);
        return (
          base === "index.ts" ||
          base === "index.js" ||
          base === "main.ts" ||
          base === "main.py" ||
          base === "app.ts" ||
          base === "server.ts" ||
          base === "mod.rs"
        );
      })
      .slice(0, 5)
      .map((f) => path.relative(rootPath, f));

    return {
      rootPath,
      totalFiles: files.length,
      totalLines,
      directories,
      techStack: { language: [], frameworks: [], databases: [], testingLibraries: [], buildTools: [], packageManager: "" },
      entryPoints,
    };
  }

  formatAsText(structure: ProjectStructure): string {
    const lines = [
      `Total: ${structure.totalFiles} files / ~${structure.totalLines.toLocaleString()} lines`,
      "",
      "Key directories:",
    ];

    for (const dir of structure.directories.slice(0, 10)) {
      const purpose = dir.purpose ? ` (${dir.purpose})` : "";
      lines.push(`  ${dir.path.padEnd(40)} ${dir.fileCount} files${purpose}`);
    }

    if (structure.entryPoints.length) {
      lines.push("", "Entry points:", ...structure.entryPoints.map((e) => `  ${e}`));
    }

    return lines.join("\n");
  }
}

function guessPurpose(dirPath: string): string | undefined {
  const lower = dirPath.toLowerCase().replace(/\\/g, "/");
  const last = lower.split("/").pop() || "";

  const map: Record<string, string> = {
    src: "source",
    lib: "library",
    utils: "utilities",
    util: "utilities",
    helpers: "helpers",
    services: "services / business logic",
    controllers: "HTTP controllers",
    routes: "routing",
    middleware: "middleware",
    models: "data models",
    schemas: "schemas",
    types: "type definitions",
    interfaces: "interfaces",
    hooks: "React hooks",
    components: "UI components",
    pages: "pages / views",
    views: "views",
    layouts: "layouts",
    styles: "styling",
    assets: "static assets",
    public: "public assets",
    tests: "tests",
    __tests__: "tests",
    test: "tests",
    spec: "tests",
    e2e: "end-to-end tests",
    scripts: "scripts",
    config: "configuration",
    db: "database",
    database: "database",
    migrations: "DB migrations",
    prisma: "Prisma ORM",
    api: "API layer",
    graphql: "GraphQL schema",
    auth: "authentication",
    store: "state management",
    context: "React context",
    providers: "providers",
  };

  return map[last];
}
