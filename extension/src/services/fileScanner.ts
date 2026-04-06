import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { SUPPORTED_EXTENSIONS, IGNORED_DIRS, MAX_FILE_SIZE_BYTES } from "shared/constants";
import { Logger } from "extension/src/utils/logger";

export class FileScanner {
  async scanWorkspace(): Promise<string[]> {
    const folders = vscode.workspace.workspaceFolders;
    if (!folders?.length) { Logger.warn("FileScanner: no workspace open"); return []; }

    const allFiles: string[] = [];
    for (const folder of folders) {
      const files = await this.scanDirectory(folder.uri.fsPath);
      allFiles.push(...files);
      Logger.info(`FileScanner: ${files.length} files in ${folder.name}`);
    }
    return allFiles;
  }

  async scanDirectory(dirPath: string): Promise<string[]> {
    const ignorePatterns = this.loadGitignore(dirPath);
    const results: string[] = [];
    await this.walkDir(dirPath, dirPath, ignorePatterns, results);
    return results;
  }

  private async walkDir(
    currentDir: string, rootPath: string,
    ignorePatterns: RegExp[], results: string[]
  ): Promise<void> {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(currentDir, { withFileTypes: true }); }
    catch { return; }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relativePath = path.relative(rootPath, fullPath);

      if (entry.name.startsWith(".")) continue;

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.includes(entry.name) ||
            ignorePatterns.some(p => p.test(relativePath))) continue;
        await this.walkDir(fullPath, rootPath, ignorePatterns, results);
      } else if (entry.isFile() && this.shouldInclude(fullPath, relativePath, ignorePatterns)) {
        results.push(fullPath);
      }
    }
  }

  private shouldInclude(fullPath: string, relativePath: string, patterns: RegExp[]): boolean {
    const ext = path.extname(fullPath).toLowerCase().replace(".", "");
    if (!SUPPORTED_EXTENSIONS.includes(ext)) return false;
    if (patterns.some(p => p.test(relativePath))) return false;
    try {
      if (fs.statSync(fullPath).size > MAX_FILE_SIZE_BYTES) return false;
    } catch { return false; }
    const name = path.basename(fullPath);
    if (name.includes(".min.") || name.endsWith(".d.ts")) return false;
    return true;
  }

  private loadGitignore(rootPath: string): RegExp[] {
    try {
      const gp = path.join(rootPath, ".gitignore");
      if (!fs.existsSync(gp)) return [];
      return fs.readFileSync(gp, "utf-8").split("\n")
        .map(l => l.trim()).filter(l => l && !l.startsWith("#"))
        .map(p => new RegExp(`(^|/)${p.replace(/\./g,"\\.")
          .replace(/\*\*/g,".*").replace(/\*/g,"[^/]*")}(/|$)`));
    } catch { return []; }
  }

  getWorkspaceRoot(): string | undefined {
    return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  }
}
