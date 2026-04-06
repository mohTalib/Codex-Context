import * as vscode from "vscode";
import * as path from "path";
import { MemoryManager } from "core/memory/memoryManager";
import { FileScanner } from "./fileScanner";
import { SUPPORTED_EXTENSIONS, AI_README_FILENAME, CONFIG } from "shared/constants";
import { Logger } from "extension/src/utils/logger";

export class ContextInjector {
  private fileWatcher: vscode.FileSystemWatcher | null = null;
  private debounceTimers = new Map<string, NodeJS.Timeout>();
  private DEBOUNCE_MS = 3000;

  constructor(private memoryManager: MemoryManager, private fileScanner: FileScanner) {}

  startWatching(): vscode.Disposable {
    const pattern = `**/*.{${SUPPORTED_EXTENSIONS.join(",")}}`;
    this.fileWatcher = vscode.workspace.createFileSystemWatcher(pattern);

    const onSave   = this.fileWatcher.onDidChange(uri => this.scheduleReindex(uri.fsPath));
    const onCreate = this.fileWatcher.onDidCreate(uri => this.scheduleReindex(uri.fsPath));
    const onDelete = this.fileWatcher.onDidDelete(uri =>
      Logger.info(`ContextInjector: deleted ${path.basename(uri.fsPath)}`)
    );

    Logger.info("ContextInjector: file watcher started");
    return {
      dispose: () => {
        this.fileWatcher?.dispose();
        onSave.dispose(); onCreate.dispose(); onDelete.dispose();
        for (const t of this.debounceTimers.values()) clearTimeout(t);
      },
    };
  }

  private scheduleReindex(filePath: string): void {
    if (path.basename(filePath) === AI_README_FILENAME) return;
    const existing = this.debounceTimers.get(filePath);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(async () => {
      this.debounceTimers.delete(filePath);
      const autoReindex = vscode.workspace
        .getConfiguration().get<boolean>(CONFIG.AUTO_REINDEX, true);
      if (!autoReindex) return;

      Logger.info(`ContextInjector: reindexing ${path.basename(filePath)}`);
      try {
        const allFiles = await this.fileScanner.scanWorkspace();
        await this.memoryManager.reindexFile(filePath, allFiles);
        vscode.window.setStatusBarMessage(
          `$(sync~spin) ProjectBrain: updated .ai-context.md for ${path.basename(path.dirname(filePath))}`,
          4000
        );
      } catch (err: any) {
        Logger.warn(`ContextInjector: reindex failed: ${err.message}`);
      }
    }, this.DEBOUNCE_MS);

    this.debounceTimers.set(filePath, timer);
  }
}
